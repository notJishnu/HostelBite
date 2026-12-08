import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
const source = stripTypeScriptTypes(
  (
    await readFile(
      new URL('../../supabase/functions/push-dispatch/index.ts', import.meta.url),
      'utf8',
    )
  ).replace(/^import .*\r?\n/, ''),
);
const job = (id, category = 'order') => ({
  id,
  category,
  lease: 'synthetic-lease',
  token: `synthetic-token-${id}`,
  userId: 'synthetic-user',
  title: 'Fixture',
  body: 'Fixture',
  data: {},
});
function worker({
  jobs = [job(1)],
  receipts = [],
  failReceipts = false,
  failSend = false,
  fanoutError = false,
  preflight = {},
  tickets = [{ status: 'ok', id: 'ticket-1' }],
} = {}) {
  const calls = [],
    sends = [];
  let handler;
  runInNewContext(source, {
    Deno: {
      env: { get: (name) => (name === 'HB_WORKER_SECRET' ? 'local-secret' : 'fixture') },
      serve: (value) => {
        handler = value;
      },
    },
    createClient: () => ({
      rpc: async (name, args) => {
        calls.push({ name, args });
        if (name === 'hb_enqueue_announcement_push_v1' && fanoutError)
          return { error: new Error('Fixture fanout failure') };
        return {
          data:
            name === 'hb_claim_push'
              ? jobs
              : name === 'hb_push_receipts'
                ? receipts
                : name === 'hb_announcement_push_preflight_v1'
                  ? preflight
                  : null,
          error: null,
        };
      },
    }),
    fetch: async (url, options) => {
      assert.ok(
        [
          'https://exp.host/--/api/v2/push/getReceipts',
          'https://exp.host/--/api/v2/push/send',
        ].includes(url),
      );
      if (url.endsWith('getReceipts')) {
        if (failReceipts) throw new Error('Synthetic receipt timeout');
        return Response.json({ data: {} });
      }
      sends.push(JSON.parse(options.body));
      if (failSend) throw new Error('Synthetic ambiguous send timeout');
      return Response.json({ data: tickets });
    },
    Response,
    AbortSignal,
    TextEncoder,
    Uint8Array,
    crypto: webcrypto,
  });
  return {
    calls,
    sends,
    run: () =>
      handler(
        new Request('https://fixture.invalid', {
          method: 'POST',
          headers: { authorization: 'Bearer local-secret' },
        }),
      ),
  };
}
test('receipt timeout does not prevent queued order notifications from being dispatched', async () => {
  const w = worker({ receipts: [{ id: 90, ticket: 'old-ticket' }], failReceipts: true });
  assert.equal((await w.run()).status, 200);
  assert.equal(w.sends.length, 1);
  assert.equal(
    w.calls.some((c) => c.name === 'hb_finish_receipt'),
    false,
  );
});
test('worker leaves ambiguous sends leased and handles missing tickets individually', async () => {
  const timedOut = worker({ failSend: true });
  assert.equal((await timedOut.run()).status, 500);
  assert.equal(
    timedOut.calls.some((c) => c.name === 'hb_finish_push'),
    false,
  );
  const partial = worker({ jobs: [job(1), job(2)] });
  assert.equal((await partial.run()).status, 200);
  const finishes = partial.calls.filter((c) => c.name === 'hb_finish_push');
  assert.equal(finishes[0].args.ticket, 'ticket-1');
  assert.equal(finishes[1].args.ticket, null);
  assert.ok(finishes[1].args.failure);
});
test('failed fanout and expired announcement preflight preserve order delivery and recipient mapping', async () => {
  const w = worker({ jobs: [job(1, 'announcement'), job(2)], fanoutError: true });
  assert.equal((await w.run()).status, 200);
  assert.equal(w.sends[0].length, 1);
  assert.equal(w.sends[0][0].to, 'synthetic-token-2');
  assert.equal(w.sends[0][0].data.recipientUserId, 'synthetic-user');
  assert.equal(w.calls.find((c) => c.name === 'hb_finish_push').args.job_id, 2);
});
