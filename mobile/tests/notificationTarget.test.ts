import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notificationTarget, notificationVisible } from '../src/navigation/notificationTarget.ts';
import { seed } from '../src/domain/seed.ts';
import { transact } from '../src/domain/marketplace.ts';

function fixture() {
  const state = transact(
    seed(),
    'student',
    { type: 'request', id: 'order-1', items: [{ listingId: 'chips', quantity: 1 }] },
    Date.now(),
  );
  state.onboarded = true;
  return state;
}

test('foreground alerts show for the intended account before details are cached and never for another account', () => {
  const state = fixture();
  assert.equal(
    notificationVisible({ recipientUserId: 'student', orderId: 'not-cached' }, state),
    true,
  );
  assert.equal(
    notificationVisible({ recipientUserId: 'student', healthCode: 'client_errors' }, state),
    true,
  );
  assert.equal(notificationVisible({ recipientUserId: 'riya', orderId: 'order-1' }, state), false);
  assert.deepEqual(notificationTarget({ recipientUserId: 'riya', orderId: 'order-1' }, state), {
    screen: 'Inbox',
  });
  state.onboarded = false;
  assert.equal(notificationVisible({ recipientUserId: 'student' }, state), false);
});
test('notification opens a participant order, including after a hostel move', () => {
  const state = fixture();
  state.people.find((p) => p.id === 'student')!.hostelId = 'demo-b';
  assert.deepEqual(notificationTarget({ orderId: 'order-1' }, state), {
    screen: 'Order',
    params: { orderId: 'order-1' },
  });
});
test('other-account and missing orders fall back to inbox, even for an administrator', () => {
  const state = fixture();
  state.currentUserId = 'riya';
  state.people.find((p) => p.id === 'riya')!.admin = true;
  assert.deepEqual(notificationTarget({ orderId: 'order-1' }, state), { screen: 'Inbox' });
  assert.deepEqual(notificationTarget({ orderId: 'missing' }, state), { screen: 'Inbox' });
});
test('listing notifications require a currently published item in the students hostel', () => {
  const state = fixture();
  assert.deepEqual(notificationTarget({ listingId: 'chips' }, state), {
    screen: 'Product',
    params: { listingId: 'chips' },
  });
  const hostel = state.hostels.find((h) => h.id === 'demo-a')!;
  hostel.active = false;
  assert.deepEqual(notificationTarget({ listingId: 'chips' }, state), { screen: 'Inbox' });
  hostel.active = true;
  state.listings.find((l) => l.id === 'chips')!.published = false;
  assert.deepEqual(notificationTarget({ listingId: 'chips' }, state), { screen: 'Inbox' });
  state.listings.find((l) => l.id === 'chips')!.published = true;
  state.people.find((p) => p.id === 'student')!.hostelId = 'demo-b';
  assert.deepEqual(notificationTarget({ listingId: 'chips' }, state), { screen: 'Inbox' });
});
test('malformed payloads and arbitrary links cannot become navigation targets', () => {
  const state = fixture();
  for (const value of [
    null,
    [],
    42,
    'https://example.test',
    { url: 'hostelbite://Admin' },
    { orderId: {} },
    { listingId: 'x'.repeat(201) },
  ])
    assert.deepEqual(notificationTarget(value, state), { screen: 'Inbox' });
  state.onboarded = false;
  assert.deepEqual(notificationTarget({ orderId: 'order-1' }, state), { screen: 'Inbox' });
});

test('announcement pushes require a valid identifier and the signed-in recipient', () => {
  const state = fixture();
  const announcementId = 'e3647ab7-8c7c-4711-aceb-5b7727930a81';
  assert.deepEqual(
    notificationTarget({ announcementId, recipientUserId: state.currentUserId }, state),
    {
      screen: 'Announcement',
      params: { announcementId },
    },
  );
  assert.deepEqual(notificationTarget({ announcementId }, state), { screen: 'Inbox' });
  assert.deepEqual(notificationTarget({ announcementId, recipientUserId: 'other' }, state), {
    screen: 'Inbox',
  });
  assert.deepEqual(
    notificationTarget({ announcementId: 'junk', recipientUserId: state.currentUserId }, state),
    { screen: 'Inbox' },
  );
});
