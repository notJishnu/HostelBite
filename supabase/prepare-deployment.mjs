import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
const migrations = new URL('./migrations/', import.meta.url);
const files = (await readdir(migrations)).filter(f => f.endsWith('.sql')).sort();
const parts = ['-- Initial HostelBite schema. Run once on the empty project.\nbegin;'];
for (const file of files) {
  const sql = (await readFile(new URL(file, migrations), 'utf8')).trim();
  if (!sql.startsWith('begin;') || !sql.endsWith('commit;')) throw new Error(`Unexpected migration structure: ${file}`);
  parts.push(`-- ${file}\n${sql.slice(6, -7)}`);
}
parts.push('commit;');
const sql = parts.join('\n\n');
await writeFile(new URL('./deploy-initial.sql', import.meta.url), sql + '\n');
console.log(`Prepared ${files.length} migrations (${sql.length} characters).`);
if (process.argv.includes('--serve')) {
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
