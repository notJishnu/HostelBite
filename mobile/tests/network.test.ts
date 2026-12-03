import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithDeadline } from '../src/services/network.ts';

const stalled: typeof fetch = async (_input, init) =>
  new Promise((_resolve, reject) => {
    const rejectAbort = () => reject(new Error('aborted'));
    if (init?.signal?.aborted) rejectAbort();
    else init?.signal?.addEventListener('abort', rejectAbort, { once: true });
  });
test('stalled network responses time out and external cancellation is preserved', async () => {
  await assert.rejects(
    fetchWithDeadline('https://example.test', undefined, 10, stalled),
    /aborted/,
  );
  const controller = new AbortController();
  const request = fetchWithDeadline(
    'https://example.test',
    { signal: controller.signal },
    30000,
    stalled,
  );
  controller.abort();
  await assert.rejects(request, /aborted/);
});
test('successful requests preserve body and headers while removing the deadline', async () => {
  let received: RequestInit | undefined;
  const transport: typeof fetch = async (_input, init) => {
    received = init;
    return new Response('ok');
  };
  const response = await fetchWithDeadline(
    'https://example.test',
    { method: 'POST', body: 'payload', headers: { 'x-test': 'value' } },
    10,
    transport,
  );
  assert.equal(await response.text(), 'ok');
  assert.equal(received?.body, 'payload');
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(received?.signal?.aborted, false);
});
