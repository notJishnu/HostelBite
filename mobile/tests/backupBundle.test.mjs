import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBundle, restoreBundle } from '../scripts/backup-bundle.mjs';

test('recovery bundle restores a dump, roles and product-photo bytes without overwriting files', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'hostelbite-bundle-'));
  const photos = path.join(root, 'photos');
  await mkdir(photos);
  await mkdir(path.join(photos, 'synthetic-owner'));
  const dump = Buffer.concat([Buffer.from('PGDMP'), randomBytes(3000)]),
    photo = randomBytes(2000);
  await writeFile(path.join(root, 'database.dump'), dump);
  await writeFile(path.join(root, 'roles.sql'), '-- Synthetic roles fixture');
  await writeFile(path.join(photos, 'synthetic-owner', 'product.jpg'), photo);
  const key = randomBytes(32),
    archive = path.join(root, 'archive'),
    recovered = path.join(root, 'recovered');
  const result = await createBundle({
    database: path.join(root, 'database.dump'),
    roles: path.join(root, 'roles.sql'),
    photos,
    output: archive,
    key,
  });
  assert.equal(result.files, 3);
  await restoreBundle({ archive, output: recovered, key });
  assert.deepEqual(await readFile(path.join(recovered, 'database.dump')), dump);
  assert.deepEqual(
    await readFile(path.join(recovered, 'photos', 'synthetic-owner', 'product.jpg')),
    photo,
  );
  assert.equal(
    await readFile(path.join(recovered, 'roles.sql'), 'utf8'),
    '-- Synthetic roles fixture',
  );
  await assert.rejects(restoreBundle({ archive, output: recovered, key }), /exist/i);
  await assert.rejects(
    createBundle({
      database: path.join(root, 'database.dump'),
      photos,
      output: path.join(photos, 'nested-backup'),
      key,
    }),
    /inside/,
  );
  await assert.rejects(
    restoreBundle({ archive, output: path.join(root, 'wrong-key'), key: randomBytes(32) }),
  );
});
