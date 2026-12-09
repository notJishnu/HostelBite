import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sealStream, restoreFile } from '../scripts/backup-crypto.mjs';

test('encrypted backups round-trip binary records and reject wrong keys or tampering', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'hostelbite-crypto-'));
  const source = Buffer.concat([
    Buffer.from('Synthetic account relationships\0'),
    randomBytes(4096),
  ]);
  const key = randomBytes(32),
    archive = path.join(directory, 'backup.enc'),
    restored = path.join(directory, 'restored.dump');
  const metadata = await sealStream(Readable.from([source]), archive, key);
  const recovered = await restoreFile(archive, restored, key);
  assert.deepEqual(await readFile(restored), source);
  assert.equal(recovered.sha256, metadata.sha256);
  assert.equal(recovered.bytes, source.length);
  assert.ok(!(await readFile(archive)).includes(Buffer.from('Synthetic account')));
  await assert.rejects(restoreFile(archive, path.join(directory, 'wrong-key'), randomBytes(32)));
  await assert.rejects(access(path.join(directory, 'wrong-key')));
  const corrupt = await readFile(archive);
  corrupt[25] ^= 1;
  await writeFile(path.join(directory, 'corrupt.enc'), corrupt);
  await assert.rejects(
    restoreFile(path.join(directory, 'corrupt.enc'), path.join(directory, 'tampered'), key),
  );
  await assert.rejects(access(path.join(directory, 'tampered')));
  await assert.rejects(restoreFile(archive, restored, key), /exist/i);
  await sealStream(Readable.from([]), path.join(directory, 'empty.enc'), key);
  assert.equal(
    (await restoreFile(path.join(directory, 'empty.enc'), path.join(directory, 'empty'), key))
      .bytes,
    0,
  );
});
