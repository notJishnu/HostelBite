import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendFood } from '../src/domain/recommendations.ts';
import { seed } from '../src/domain/seed.ts';

test('recommendations use only the current buyer’s saved and following signals', () => {
  const s = seed();
  const item = s.listings.find((l) => l.id === 'noodles')!;
  s.favorites = [{ userId: 'riya', listingId: item.id }];
  assert.equal(recommendFood(s).find((r) => r.id === item.id)?.reason, 'Available in your hostel');
  s.follows = [`${s.currentUserId}:${item.sellerId}`];
  assert.equal(recommendFood(s).find((r) => r.id === item.id)?.reason, 'From a seller you follow');
  s.favorites.push({ userId: s.currentUserId, listingId: item.id });
  assert.equal(recommendFood(s)[0].id, item.id);
  assert.equal(recommendFood(s)[0].reason, 'Saved by you');
});
test('recommendations exclude unavailable inventory and closed or suspended sellers', () => {
  const s = seed();
  const first = recommendFood(s);
  assert.ok(first.length > 0 && first.length <= 4);
  s.people
    .filter((p) => p.id !== s.currentUserId)
    .forEach((p) => {
      p.open = false;
    });
  assert.deepEqual(recommendFood(s), []);
  s.people.forEach((p) => {
    p.open = true;
    p.suspended = true;
  });
  assert.deepEqual(recommendFood(s), []);
  s.people.forEach((p) => {
    p.suspended = false;
  });
  s.listings.forEach((l) => {
    l.stock = 0;
  });
  assert.deepEqual(recommendFood(s), []);
});
