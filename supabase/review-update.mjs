// Serve only the reviewed, secret-free incremental migration, never workspace files.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
const sql = process.argv.includes('--phase1') ? (await Promise.all(['migrations/202612040011_operational_monitoring.sql','migrations/202612040012_sorted_pages.sql','migrations/202612040013_push_recipient.sql','configure-monitoring.sql'].map(file => readFile(new URL(`./${file}`, import.meta.url), 'utf8')))).join('\n') : process.argv.includes('--priority') ? await readFile(new URL('./migrations/202612040010_push_priority.sql', import.meta.url), 'utf8') : process.argv.includes('--push')
  ? await readFile(new URL('./configure-push.sql', import.meta.url), 'utf8')
  : (await Promise.all(['202612030007_bounded_snapshot.sql','202612030008_bounded_commands.sql','202612030009_detail.sql'].map(file => readFile(new URL(`./migrations/${file}`, import.meta.url), 'utf8')))).join('\n');
const phase2Sql = process.argv.includes('--phase2-fixes') ? await readFile(new URL('./migrations/202612040015_validation_metrics.sql', import.meta.url), 'utf8') : process.argv.includes('--phase2') ? await readFile(new URL('./migrations/202612040014_trust_retention.sql', import.meta.url), 'utf8') : sql;
const reviewStateSql = process.argv.includes('--review-state') ? await readFile(new URL('./migrations/202612040016_review_submission_state.sql', import.meta.url), 'utf8') : phase2Sql;
const phase3Sql = process.argv.includes('--phase3-qa') ? await readFile(new URL('./verify-phase3-recommendations.sql', import.meta.url), 'utf8') : process.argv.includes('--phase3') ? await readFile(new URL('./migrations/202612050017_recommendations.sql', import.meta.url), 'utf8') : reviewStateSql;
const escaped = phase3Sql.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const functionSource = await readFile(new URL('./functions/push-dispatch/index.ts', import.meta.url), 'utf8');
createServer((req,res) => {
  if(req.url !== '/' && req.url !== '/push-function') { res.writeHead(404).end(); return; }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'"});
  res.end(`<title>HostelBite incremental migration</title><h1>HostelBite deployment review</h1><pre id="migration">${req.url === '/push-function' ? functionSource.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;') : escaped}</pre>`);
}).listen(8890,'127.0.0.1',()=>console.log('Incremental migration review: http://127.0.0.1:8890'));
