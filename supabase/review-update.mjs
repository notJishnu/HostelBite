// Serve only the reviewed, secret-free incremental migration, never workspace files.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
const sql = (await Promise.all(['202612030007_bounded_snapshot.sql','202612030008_bounded_commands.sql','202612030009_detail.sql'].map(file => readFile(new URL(`./migrations/${file}`, import.meta.url), 'utf8')))).join('\n');
const escaped = sql.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
createServer((req,res) => {
  if(req.url !== '/') { res.writeHead(404).end(); return; }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'"});
  res.end(`<title>HostelBite incremental migration</title><h1>Pagination and monitoring</h1><pre id="migration">${escaped}</pre>`);
}).listen(8890,'127.0.0.1',()=>console.log('Incremental migration review: http://127.0.0.1:8890'));
