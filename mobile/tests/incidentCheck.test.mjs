import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBoundaries } from '../scripts/incident-check.mjs';
test('incident probe detects exposure and outages without including response bodies', async () => {
  let index = 0;
  const results = await checkBoundaries(
    'https://fixture.supabase.co',
    'public-test-key',
    async () => {
      index++;
      if (index === 3) throw new Error('Sensitive provider error');
      return new Response('Sensitive response', { status: index === 1 ? 200 : 401 });
    },
  );
  assert.deepEqual(results, [
    { operation: 'snapshot', status: 200 },
    { operation: 'delete-account', status: 'unreachable' },
  ]);
  assert.deepEqual(
    await checkBoundaries(
      'https://fixture.supabase.co',
      'public-test-key',
      async () => new Response('', { status: 401 }),
    ),
    [],
  );
  await assert.rejects(
    checkBoundaries('http://localhost', 'key', async () => {
      throw new Error('Must not fetch');
    }),
  );
});
