import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../src/domain/seed.ts';
import { mergeSnapshot } from '../src/state/mergeSnapshot.ts';
import { transact } from '../src/domain/marketplace.ts';

test('background refresh preserves loaded pages and authoritative listing changes', () => {
  const old = seed();
  const incoming = structuredClone(old);
  incoming.listings = [{ ...old.listings[0], stock: 0, published: false }];
  const merged = mergeSnapshot(old, incoming);
  assert.equal(merged.listings.length, old.listings.length);
  assert.equal(merged.listings.find((l) => l.id === old.listings[0].id)?.published, false);
});
test('account or hostel changes discard cached pages; missing active orders are not retained', () => {
  const old = transact(
    seed(),
    'student',
    { type: 'request', id: 'active', items: [{ listingId: 'chips', quantity: 1 }] },
    Date.now(),
  );
  const incoming = structuredClone(old);
  incoming.orders = [];
  incoming.listings = [];
  assert.equal(mergeSnapshot(old, incoming).orders.length, 0);
  incoming.currentUserId = 'riya';
  assert.equal(mergeSnapshot(old, incoming).listings.length, 0);
  incoming.currentUserId = old.currentUserId;
  incoming.people.find((p) => p.id === incoming.currentUserId)!.hostelId = 'elsewhere';
  assert.equal(mergeSnapshot(old, incoming).listings.length, 0);
});

test('a paused hostel discards old listing pages but retains participant order history', () => {
  const now = Date.now();
  let old = transact(
    seed(),
    'student',
    {
      type: 'request',
      id: 'historic',
      items: [{ listingId: 'chips', quantity: 1 }],
    },
    now,
  );
  old = transact(old, 'aarav', { type: 'accept', orderId: 'historic' }, now);
  old = transact(old, 'aarav', { type: 'complete', orderId: 'historic' }, now);
  const incoming = structuredClone(old);
  incoming.hostels.find((h) => h.id === 'demo-a')!.active = false;
  incoming.listings = [];
  incoming.orders = [];
  const merged = mergeSnapshot(old, incoming);
  assert.deepEqual(merged.listings, []);
  assert.equal(merged.orders.find((o) => o.id === 'historic')?.status, 'completed');
});
