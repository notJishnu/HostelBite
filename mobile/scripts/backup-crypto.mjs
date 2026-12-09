import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { Transform, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const magic = Buffer.from('HBBAK001');
function validateKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw new Error('A 32-byte backup encryption key is required.');
}
function digest() {
  const hash = createHash('sha256');
  let bytes = 0;
  return {
    stream: new Transform({
      transform(chunk, encoding, done) {
        hash.update(chunk);
        bytes += chunk.length;
        done(null, chunk);
      },
    }),
    result: () => ({ bytes, sha256: hash.digest('hex') }),
    bytes: () => bytes,
  };
}
// Stream encryption keeps dumps off plaintext disk and avoids buffering a database in memory.
export async function sealStream(source, destination, key) {
  validateKey(key);
  const iv = randomBytes(12),
    header = Buffer.concat([magic, iv]);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  const output = await open(destination, 'wx', 0o600),
    checksum = digest();
  try {
    await output.write(header, 0, header.length, 0);
    await pipeline(
      source,
      checksum.stream,
      cipher,
      createWriteStream(destination, { fd: output.fd, start: header.length, autoClose: false }),
    );
    const tag = cipher.getAuthTag();
    await output.write(tag, 0, tag.length, header.length + checksum.bytes());
    return checksum.result();
  } catch (error) {
    await output.close().catch(() => {});
    await unlink(destination).catch(() => {}); // Only the file opened exclusively by this call.
    throw error;
  } finally {
    await output.close().catch(() => {});
  }
}

// Never overwrites an existing file. Authentication failure removes this call's partial output.
export async function restoreFile(source, destination, key) {
  validateKey(key);
  const input = await open(source, 'r');
  let output;
  try {
    const { size } = await input.stat();
    if (size < 36) throw new Error('Truncated backup archive.');
    const header = Buffer.alloc(20),
      tag = Buffer.alloc(16);
    await input.read(header, 0, 20, 0);
    await input.read(tag, 0, 16, size - 16);
    if (!header.subarray(0, 8).equals(magic)) throw new Error('Unsupported backup archive.');
    const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(8));
    decipher.setAAD(header);
    decipher.setAuthTag(tag);
    const checksum = digest();
    output = await open(destination, 'wx', 0o600);
    const encrypted =
      size === 36
        ? Readable.from([])
        : createReadStream(source, { fd: input.fd, start: 20, end: size - 17, autoClose: false });
    await pipeline(
      encrypted,
      decipher,
      checksum.stream,
      createWriteStream(destination, { fd: output.fd, autoClose: false }),
    );
    return checksum.result();
  } catch (error) {
    if (output) {
      await output.close().catch(() => {});
      await unlink(destination).catch(() => {});
    }
    throw error;
  } finally {
    await input.close().catch(() => {});
    await output?.close().catch(() => {});
  }
}
