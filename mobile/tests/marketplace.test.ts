import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transact, expireOrders, REQUEST_MS, PICKUP_MS, total } from '../src/domain/marketplace.ts';
import { seed } from '../src/domain/seed.ts';
const now = 1_800_000_000_000;
const request = (id = 'o1', quantity = 2) => ({
  type: 'request' as const,
  id,
  items: [{ listingId: 'chips', quantity }],
});

test('demo hostel lifecycle stages new entries and pauses only new orders', () => {
  const staged = transact(
    seed(),
    'admin',
    {
      type: 'hostelCreate',
      id: 'pilot',
      name: 'Campus East',
      code: ' kp-e ',
    },
    now,
  );
  assert.deepEqual(
    staged.hostels.find((h) => h.id === 'pilot'),
    {
      id: 'pilot',
      name: 'Campus East',
      code: 'KP-E',
      active: false,
      staged: true,
    },
  );
  const activate = { type: 'hostelStatus' as const, id: 'pilot', active: true };
  assert.throws(() => transact(staged, 'student', activate, now), /admin/i);
  assert.equal(
    transact(staged, 'admin', activate, now).hostels.find((h) => h.id === 'pilot')?.active,
    true,
  );
  const ordered = transact(staged, 'student', request(), now);
  const paused = transact(ordered, 'admin', { ...activate, id: 'demo-a', active: false }, now);
  assert.throws(() => transact(paused, 'student', request('blocked'), now), /paused/);
  assert.equal(
    transact(paused, 'aarav', { type: 'accept', orderId: 'o1' }, now).orders[0].status,
    'accepted',
  );
});
test('request leaves stock available; acceptance reserves; seller completes once', () => {
  const initial = seed();
  let state = transact(initial, 'student', request(), now);
  assert.equal(state.listings[0].stock, 8);
  assert.equal(state.orders[0].deadline, now + REQUEST_MS);
  assert.equal(total(state.orders[0]), 4000);
  state = transact(state, 'aarav', { type: 'accept', orderId: 'o1' }, now + 100);
  assert.equal(state.listings[0].stock, 6);
  assert.equal(state.orders[0].deadline, now + 100 + PICKUP_MS);
  state = transact(state, 'aarav', { type: 'complete', orderId: 'o1' }, now + 200);
  assert.equal(state.orders[0].status, 'completed');
  assert.throws(() => transact(state, 'aarav', { type: 'complete', orderId: 'o1' }, now + 300));
  assert.equal(initial.orders.length, 0);
});
test('competing requests cannot oversell; failure does not mutate state', () => {
  let state = transact(seed(), 'student', request('o1', 6), now);
  state = transact(state, 'riya', request('o2', 5), now);
  state = transact(state, 'aarav', { type: 'accept', orderId: 'o1' }, now + 100);
  assert.throws(
    () => transact(state, 'aarav', { type: 'accept', orderId: 'o2' }, now + 101),
    /unavailable/,
  );
  assert.equal(state.listings[0].stock, 2);
  assert.equal(state.orders.find((o) => o.id === 'o2')!.status, 'pending');
});
test('request and pickup expire at exact boundaries and release stock only once', () => {
  const pending = transact(seed(), 'student', request(), now);
  assert.equal(expireOrders(pending, now + REQUEST_MS).orders[0].status, 'expired');
  assert.throws(() =>
    transact(pending, 'aarav', { type: 'accept', orderId: 'o1' }, now + REQUEST_MS),
  );
  const accepted = transact(pending, 'aarav', { type: 'accept', orderId: 'o1' }, now + 1);
  const expired = expireOrders(accepted, now + 1 + PICKUP_MS);
  assert.equal(expired.orders[0].status, 'cancelled');
  assert.equal(expired.listings[0].stock, 8);
  assert.equal(expireOrders(expired, now + 2 * PICKUP_MS).listings[0].stock, 8);
  assert.throws(() =>
    transact(accepted, 'aarav', { type: 'complete', orderId: 'o1' }, now + 1 + PICKUP_MS),
  );
});
test('reject cross-hostel, own listings, mixed sellers, duplicate items, invalid quantities and closed shops', () => {
  const state = seed();
  state.people[0].hostelId = 'demo-b';
  assert.throws(() => transact(state, 'student', request(), now), /hostel/);
  assert.throws(() => transact(seed(), 'aarav', request(), now), /own items/);
  assert.throws(
    () =>
      transact(
        seed(),
        'student',
        {
          type: 'request',
          id: 'mix',
          items: [
            { listingId: 'chips', quantity: 1 },
            { listingId: 'juice', quantity: 1 },
          ],
        },
        now,
      ),
    /one seller/,
  );
  assert.throws(
    () =>
      transact(
        seed(),
        'student',
        {
          type: 'request',
          id: 'dupe',
          items: [
            { listingId: 'chips', quantity: 1 },
            { listingId: 'chips', quantity: 1 },
          ],
        },
        now,
      ),
    /Duplicate/,
  );
  for (const quantity of [0, -1, 0.5, 9, NaN])
    assert.throws(() => transact(seed(), 'student', request('bad', quantity), now));
  const closed = seed();
  closed.people[1].open = false;
  assert.throws(() => transact(closed, 'student', request(), now), /not accepting/);
});
test('multi-item acceptance is all-or-nothing', () => {
  let state = transact(
    seed(),
    'student',
    {
      type: 'request',
      id: 'multi',
      items: [
        { listingId: 'chips', quantity: 2 },
        { listingId: 'noodles', quantity: 3 },
      ],
    },
    now,
  );
  state = transact(state, 'aarav', { type: 'stock', listingId: 'noodles', stock: 0 }, now);
  assert.throws(() => transact(state, 'aarav', { type: 'accept', orderId: 'multi' }, now));
  assert.equal(state.listings[0].stock, 8);
});
test('buyer cancellation releases reservation and enforces participant access', () => {
  let state = transact(seed(), 'student', request(), now);
  state = transact(state, 'aarav', { type: 'accept', orderId: 'o1' }, now + 1);
  assert.throws(() =>
    transact(state, 'riya', { type: 'cancel', orderId: 'o1', reason: 'Changed plans' }, now + 2),
  );
  state = transact(
    state,
    'student',
    { type: 'cancel', orderId: 'o1', reason: 'Changed plans' },
    now + 2,
  );
  assert.equal(state.listings[0].stock, 8);
});
test('snapshots survive price, payment and room changes', () => {
  let state = transact(seed(), 'student', request(), now);
  state = transact(
    state,
    'aarav',
    { type: 'listing', listing: { ...state.listings[0], price: 9000 } },
    now,
  );
  state = transact(
    state,
    'aarav',
    {
      type: 'profile',
      name: 'Aarav',
      room: '999',
      hostelId: 'demo-a',
      payment: 'Cash',
      phone: '',
      sharePhone: false,
    },
    now,
  );
  assert.equal(state.orders[0].room, '308');
  assert.equal(state.orders[0].lines[0].price, 2000);
  assert.equal(state.orders[0].payment, 'UPI');
});
test('hostel transfer blocked by active orders, then unpublishes old listings', () => {
  const command = {
    type: 'profile' as const,
    name: 'Aarav',
    room: '501',
    hostelId: 'demo-b',
    payment: 'UPI' as const,
    phone: '',
    sharePhone: false,
  };
  const state = transact(seed(), 'student', request(), now);
  assert.throws(() => transact(state, 'aarav', command, now), /active orders/);
  const moved = transact(seed(), 'aarav', command, now);
  assert.equal(moved.people[1].open, false);
  assert.ok(moved.listings.filter((l) => l.sellerId === 'aarav').every((l) => !l.published));
});
test('selling suspension is admin-only, cancels pending, but preserves buying', () => {
  let state = transact(seed(), 'student', request(), now);
  assert.throws(() =>
    transact(state, 'riya', { type: 'suspend', sellerId: 'aarav', suspended: true }, now),
  );
  state = transact(state, 'admin', { type: 'suspend', sellerId: 'aarav', suspended: true }, now);
  assert.equal(state.orders[0].status, 'cancelled');
  assert.throws(() => transact(state, 'aarav', { type: 'availability', open: true }, now));
  state = transact(
    state,
    'aarav',
    { type: 'request', id: 'buy', items: [{ listingId: 'juice', quantity: 1 }] },
    now,
  );
  assert.equal(state.orders[0].status, 'pending');
});
test('one buyer review per completed order, optional text; chat is private', () => {
  let state = transact(seed(), 'student', request(), now);
  const review = { type: 'review' as const, orderId: 'o1', stars: 5, text: '' };
  assert.throws(() => transact(state, 'student', review, now));
  assert.throws(() =>
    transact(state, 'riya', { type: 'message', orderId: 'o1', id: 'msg', text: 'hello' }, now),
  );
  state = transact(state, 'aarav', { type: 'accept', orderId: 'o1' }, now);
  state = transact(state, 'aarav', { type: 'complete', orderId: 'o1' }, now + 1);
  state = transact(state, 'student', review, now + 2);
  assert.equal(state.reviews[0].stars, 5);
  assert.throws(() => transact(state, 'student', review, now + 3));
});
