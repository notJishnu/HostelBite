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
for (const [name, args] of [
  ['hb_snapshot_v2', {}],
  ['hb_page_v2', { collection: 'listings' }],
  ['hb_detail_v1', { collection: 'orders', target_id: 'boundary-check' }],
  ['hb_monitor_v1', {}],
  ['hb_seller_summary_v1', {}],
  ['hb_seller_trust_v1', { seller_id: '11111111-1111-4111-8111-111111111111' }],
  ['hb_retention_food_v1', { saved_only: true }],
  ['hb_recommendations_v1', {}],
  ['hb_report_detail_v1', { report_id: 'boundary-check' }],
  ['hb_report_fault_v1', { event_id: crypto.randomUUID(), fault_code: 'render_failed', app_version: 'boundary-check', platform: 'web' }],
]) {
  const result = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(15000) });
  assert.equal(result.status, 401, `${name} must reject anonymous access`);
  console.log(`${name}: anonymous access denied (401)`);
}
