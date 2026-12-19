import { readFile, readdir, writeFile, mkdir, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const args = process.argv.slice(2);
const mode = args.shift();
if (!['--preview','--serve','--generate'].includes(mode)) throw new Error('Choose explicit preview, serve or generate mode.');
const options = {};
while (args.length) {
  const key = args.shift();
  if (!['--from','--to','--output','--fresh-database'].includes(key) || key in options)
    throw new Error('Unknown or duplicate option.');
  options[key] = key === '--fresh-database' ? true : args.shift();
}
const first = options['--from'], last = options['--to'];
if (!/^\d{12}$/.test(first ?? '') || !/^\d{12}$/.test(last ?? '') || first > last)
  throw new Error('Specify an ordered --from and --to version range.');
if (mode === '--generate' && (!options['--fresh-database'] || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*\.sql$/.test(options['--output'] ?? '')))
  throw new Error('Generation requires --fresh-database and --output with a new SQL filename.');
if (mode !== '--generate' && (options['--fresh-database'] || options['--output']))
  throw new Error('Preview and serve cannot generate files.');
const migrations = new URL('./migrations/', import.meta.url);
const available = (await readdir(migrations)).filter(f => f.endsWith('.sql')).sort();
if (![first,last].every(v => available.some(f => f.startsWith(v + '_')))) throw new Error('Unknown range endpoint.');
const files = available.filter(f => f.slice(0,12) >= first && f.slice(0,12) <= last);
const parts = ['-- Initial HostelBite schema. Run once on the empty project.\nbegin;'];
for (const file of files) {
  const sql = (await readFile(new URL(file, migrations), 'utf8')).trim();
  if (!sql.startsWith('begin;') || !sql.endsWith('commit;')) throw new Error(`Unexpected migration structure: ${file}`);
  parts.push(`-- ${file}\n${sql.slice(6, -7)}`);
}
parts.push('commit;');
const sql = parts.join('\n\n');
if (mode === '--generate') {
  const directory = fileURLToPath(new URL('../artifacts/deployment/', import.meta.url));
  await mkdir(directory, { recursive: true });
  if ((await realpath(directory)).toLowerCase() !== resolve(directory).toLowerCase())
    throw new Error('Output directory cannot redirect through a symlink.');
  await writeFile(resolve(directory, options['--output']), sql + '\n', { flag: 'wx' });
}
if (mode === '--preview') process.stdout.write(sql + '\n');
console.log(`Prepared ${files.length} migrations (${sql.length} characters).`);
if (mode === '--serve') {
  // Only this generated, secret-free SQL is served. No filesystem browsing.
  const escaped = sql.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const html = `<!doctype html><html><title>HostelBite migration review</title><body><h1>HostelBite database migration</h1><p>Five migrations in one transaction. No credentials or user records included.</p><details><summary>View migration SQL</summary><pre id="migration">${escaped}</pre></details></body></html>`;
  const functions = await Promise.all(['delete-account', 'push-dispatch'].map(async name => {
    const source = await readFile(new URL(`./functions/${name}/index.ts`, import.meta.url), 'utf8');
    return `<details><summary>${name}</summary><pre id="${name}">${source.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</pre></details>`;
  }));
  createServer((req, res) => {
    if (req.url !== '/' && req.url !== '/functions') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'" });
    res.end(req.url === '/' ? html : `<!doctype html><title>HostelBite function review</title><h1>Edge function source</h1>${functions.join('')}`);
  }).listen(8788, '127.0.0.1', () => console.log('Review at http://127.0.0.1:8788'));
}
