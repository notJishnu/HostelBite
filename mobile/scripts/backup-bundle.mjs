import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { sealStream, restoreFile } from './backup-crypto.mjs';

const archiveName = (logical) => `${createHash('sha256').update(logical).digest('hex')}.enc`;
function keyCheck(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw new Error('Load a 32-byte encryption key from your secret manager.');
}
function separate(source, destination) {
  const normalize = (value) =>
    process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  const root = normalize(source),
    target = normalize(destination);
  if (target === root || target.startsWith(root + path.sep))
    throw new Error('Output must not be inside the source directory.');
}
function safeLogical(logical) {
  if (
    typeof logical !== 'string' ||
    !logical ||
    logical.length > 1000 ||
    /[\\:\x00-\x1f<>"|?*]/.test(logical) ||
    logical
      .split('/')
      .some(
        (part) =>
          !part ||
          part === '.' ||
          part === '..' ||
          /[. ]$/.test(part) ||
          /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part),
      )
  )
    throw new Error('Unsafe recovery file name.');
  return logical;
}
async function regularFile(file) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink())
    throw new Error('Backup sources must be regular files, not links.');
  return stat;
}

// Packages an already exported custom-format PostgreSQL dump and private-bucket photo tree.
// This does not connect to Supabase, run SQL, delete source exports, or upload off-site.
export async function createBundle({ database, roles, photos, output, key }) {
  keyCheck(key);
  separate(photos, output);
  await regularFile(database);
  const db = await open(database, 'r');
  try {
    const header = Buffer.alloc(5);
    await db.read(header, 0, 5, 0);
    if (header.toString() !== 'PGDMP')
      throw new Error('Use a PostgreSQL custom-format dump (pg_dump -Fc).');
  } finally {
    await db.close();
  }
  const photoStat = await lstat(photos);
  if (!photoStat.isDirectory() || photoStat.isSymbolicLink())
    throw new Error('Photo source must be a real directory.');
  if (roles) await regularFile(roles);
  await mkdir(output, { mode: 0o700 }); // A fresh destination is required, including for retries.
  const files = [],
    names = new Set();
  async function add(source, logical) {
    safeLogical(logical);
    if (names.has(logical.toLowerCase())) throw new Error('Duplicate recovery file name.');
    names.add(logical.toLowerCase());
    if (files.length >= 50000) throw new Error('Backup inventory exceeds the local tool limit.');
    const file = archiveName(logical);
    const hash = await sealStream(createReadStream(source), path.join(output, file), key);
    files.push({ logical, file, ...hash });
  }
  async function walk(directory, prefix, depth = 0) {
    if (depth > 10) throw new Error('Photo directory is too deep.');
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const logical = safeLogical(`${prefix}/${entry.name}`),
        source = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Photo links are not allowed.');
      if (entry.isDirectory()) await walk(source, logical, depth + 1);
      else {
        const stat = await regularFile(source);
        if (stat.size > 2097152) throw new Error('A photo exceeds the listing bucket size limit.');
        await add(source, logical);
      }
    }
  }
  await add(database, 'database.dump');
  if (roles) await add(roles, 'roles.sql');
  await walk(photos, 'photos');
  const manifest = { format: 1, createdAt: new Date().toISOString(), files };
  // The authenticated manifest is written last. Its absence means an incomplete backup.
  await sealStream(
    Readable.from([Buffer.from(JSON.stringify(manifest))]),
    path.join(output, 'manifest.enc'),
    key,
  );
  return {
    files: files.length,
    bytes: files.reduce((sum, f) => sum + f.bytes, 0),
    rolesIncluded: Boolean(roles),
  };
}

export async function restoreBundle({ archive, output, key }) {
  keyCheck(key);
  separate(archive, output);
  const manifestPath = path.join(archive, 'manifest.enc');
  if ((await regularFile(manifestPath)).size > 25 * 1024 * 1024)
    throw new Error('Recovery manifest is too large.');
  await mkdir(output, { mode: 0o700 });
  const recoveredManifest = path.join(output, 'manifest.json');
  await restoreFile(manifestPath, recoveredManifest, key);
  const manifest = JSON.parse(await readFile(recoveredManifest, 'utf8'));
  if (manifest.format !== 1 || !Array.isArray(manifest.files) || manifest.files.length > 50000)
    throw new Error('Unsupported recovery manifest.');
  const seen = new Set();
  // Validate every path before extracting any payload. Never execute the restored SQL.
  for (const entry of manifest.files) {
    safeLogical(entry.logical);
    const canonical = entry.logical.toLowerCase();
    if (
      seen.has(canonical) ||
      (!['database.dump', 'roles.sql'].includes(entry.logical) &&
        !entry.logical.startsWith('photos/')) ||
      entry.file !== archiveName(entry.logical) ||
      !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes < 0
    )
      throw new Error('Invalid or duplicate recovery entry.');
    seen.add(canonical);
  }
  if (!seen.has('database.dump')) throw new Error('Recovery bundle is missing the database dump.');
  for (const entry of manifest.files) {
    const source = path.join(archive, entry.file),
      target = path.join(output, ...entry.logical.split('/'));
    await regularFile(source);
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    const actual = await restoreFile(source, target, key);
    if (actual.bytes !== entry.bytes || actual.sha256 !== entry.sha256) {
      await unlink(target); // Only the newly restored file from this call.
      throw new Error('Recovered content does not match the authenticated manifest.');
    }
  }
  const result = { files: manifest.files.length, createdAt: manifest.createdAt };
  await writeFile(path.join(output, 'RESTORE_COMPLETE.json'), JSON.stringify(result), {
    flag: 'wx',
    mode: 0o600,
  });
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action, ...rest] = process.argv.slice(2),
    args = {};
  for (let i = 0; i < rest.length; i += 2) {
    if (
      !['--database', '--roles', '--photos', '--archive', '--output'].includes(rest[i]) ||
      !rest[i + 1]
    )
      throw new Error('Invalid backup arguments.');
    args[rest[i].slice(2)] = path.resolve(rest[i + 1]);
  }
  const encoded = (process.env.HB_BACKUP_KEY_BASE64 ?? '').trim(),
    key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded)
    throw new Error('Set HB_BACKUP_KEY_BASE64 from your secret manager.');
  if (!args.output) throw new Error('Supply a fresh --output directory.');
  if (action === 'create' && args.database && args.photos)
    console.log(JSON.stringify(await createBundle({ ...args, key })));
  else if (action === 'restore' && args.archive)
    console.log(JSON.stringify(await restoreBundle({ ...args, key })));
  else
    throw new Error(
      'Use create --database DUMP --photos DIRECTORY [--roles SQL] --output NEW_DIRECTORY, or restore --archive DIRECTORY --output NEW_DIRECTORY.',
    );
}
