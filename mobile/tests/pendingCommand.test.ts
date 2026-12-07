import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandIntent, pendingKey, readPending } from '../src/services/pendingCommand.ts';

test('order retry recognizes a regenerated form ID but distinguishes changed quantities', () => {
  const first = {
    type: 'request' as const,
    id: 'first',
    items: [{ listingId: 'chips', quantity: 2 }],
  };
  assert.equal(commandIntent(first), commandIntent({ ...first, id: 'retry' }));
  assert.notEqual(
    commandIntent(first),
    commandIntent({ ...first, items: [{ listingId: 'chips', quantity: 3 }] }),
  );
});
test('persisted retries retain the original server payload and isolate accounts', () => {
  const command = {
    type: 'request',
    id: 'original',
    items: [{ listingId: 'chips', quantity: 2, expectedPrice: 2000 }],
  };
  const saved = { id: 'receipt', intent: 'digest', command, createdAt: Date.now() };
  assert.deepEqual(readPending(JSON.stringify(saved)), saved);
  assert.notEqual(pendingKey('buyer'), pendingKey('seller'));
  assert.equal(readPending(null), null);
});
test('staging retry keeps the original request identity after reopening the form', () => {
  const stage = { type: 'hostelCreate' as const, id: 'original', name: 'Pilot East', code: 'KP-E' };
  assert.equal(commandIntent(stage), commandIntent({ ...stage, id: 'after-reload' }));
  assert.notEqual(commandIntent(stage), commandIntent({ ...stage, code: 'KP-W' }));
  const edit = { ...stage, type: 'hostelEdit' as const };
  assert.notEqual(commandIntent(edit), commandIntent({ ...edit, id: 'another-hostel' }));
});
test('corrupt or expired pending actions fail closed instead of generating a fresh submission', () => {
  assert.throws(() => readPending('{bad'));
  assert.throws(() => readPending('{}'));
  assert.throws(() =>
    readPending(
      JSON.stringify({
        id: 'receipt',
        intent: 'digest',
        command: {},
        createdAt: Date.now() - 30 * 86400_000,
      }),
    ),
  );
});
