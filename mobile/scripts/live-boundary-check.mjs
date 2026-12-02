// Read-only boundary checks: no session, user, or service-role credential is used.
import { loadEnvFile } from 'node:process';
import assert from 'node:assert/strict';
loadEnvFile('.env');
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key?.startsWith('sb_publishable_')) throw new Error('Configure the public project connection first.');
for (const name of ['delete-account', 'push-dispatch']) {
  const response = await fetch(`${url}/functions/v1/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 401, `${name} must reject requests without authentication`);
  console.log(`${name}: rejected unauthenticated request (401)`);
}
const response = await fetch(`${url}/rest/v1/rpc/hb_snapshot`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) });
assert.equal(response.status, 401, 'Anonymous access to student data must be denied');
console.log('hb_snapshot: anonymous student-data access denied (401)');
