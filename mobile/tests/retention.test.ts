import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repeatOrder, sellerTrust } from '../src/domain/retention.ts';
import { seed } from '../src/domain/seed.ts';
import { transact } from '../src/domain/marketplace.ts';
const now = 1800000000000;
function completed() {
  let s = seed();
  s.onboarded = true;
  s = transact(
    s,
    'student',
    {
      type: 'request',
      id: 'repeat',
      items: [
        { listingId: 'chips', quantity: 3 },
        { listingId: 'noodles', quantity: 1 },
      ],
    },
    now,
  );
  s = transact(s, 'aarav', { type: 'accept', orderId: 'repeat' }, now + 1);
  return transact(s, 'aarav', { type: 'complete', orderId: 'repeat' }, now + 2);
}
test('repeat preparation uses current prices, limits stock and explains omissions', () => {
  const s = completed();
  const chips = s.listings.find((l) => l.id === 'chips')!;
  chips.price += 100;
  chips.stock = 1;
  s.listings.find((l) => l.id === 'noodles')!.published = false;
  const result = repeatOrder(s, s.orders[0]);
  assert.deepEqual(result.items, [{ listingId: 'chips', quantity: 1 }]);
  assert.equal(result.notices.length, 3);
  assert.equal(s.orders.length, 1);
  s.people.find((p) => p.id === 'aarav')!.open = false;
  assert.throws(() => repeatOrder(s, s.orders[0]), /accepting/);
});
test('repeat orders reject other buyers and unavailable inventory', () => {
  const s = completed();
  s.currentUserId = 'riya';
  assert.throws(() => repeatOrder(s, s.orders[0]), /your completed/);
  s.currentUserId = 'student';
  s.listings.forEach((l) => {
    l.stock = 0;
  });
  assert.throws(() => repeatOrder(s, s.orders[0]), /None/);
});
test('saved food remains scoped to its owner in the demo', () => {
  let s = seed();
  s = transact(s, 'student', { type: 'favorite', listingId: 'chips', saved: true }, now);
  s = transact(s, 'riya', { type: 'favorite', listingId: 'chips', saved: true }, now);
  s = transact(s, 'student', { type: 'favorite', listingId: 'chips', saved: false }, now);
  assert.deepEqual(s.favorites, [{ userId: 'riya', listingId: 'chips' }]);
});
test('badges require disclosed evidence thresholds and never round up eligibility', () => {
  const s = seed();
  assert.equal(sellerTrust(s, 'aarav').wellReviewed, false);
  s.reviews = Array.from({ length: 20 }, (_, n) => ({
    orderId: `r${n}`,
    buyerId: 'student',
    sellerId: 'aarav',
    stars: n < 9 ? 5 : 4,
    text: '',
  }));
  assert.equal(sellerTrust(s, 'aarav').average, 4.5);
  assert.equal(sellerTrust(s, 'aarav').wellReviewed, false);
});
