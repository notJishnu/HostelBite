import type { Marketplace } from '../domain/marketplace.ts';

export type NotificationTarget =
  | { screen: 'Order'; params: { orderId: string } }
  | { screen: 'Product'; params: { listingId: string } }
  | { screen: 'Announcement'; params: { announcementId: string } }
  | { screen: 'Inbox' };

// Push payloads are hints, never navigation URLs or evidence of authorization.
export function notificationTarget(data: unknown, state: Marketplace): NotificationTarget {
  const inbox = { screen: 'Inbox' } as const;
  if (!data || typeof data !== 'object' || Array.isArray(data) || !state.onboarded) return inbox;
  const recipient = (data as Record<string, unknown>).recipientUserId;
  if (recipient !== undefined && recipient !== state.currentUserId) return inbox;
  const { orderId, listingId, announcementId } = data as Record<string, unknown>;
  const me = state.people.find((p) => p.id === state.currentUserId);
  if (!me) return inbox;
  if (
    typeof announcementId === 'string' &&
    recipient === me.id &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(announcementId)
  )
    return { screen: 'Announcement', params: { announcementId } };
  if (typeof orderId === 'string' && orderId.length <= 200) {
    const order = state.orders.find((o) => o.id === orderId);
    if (order && (order.buyerId === me.id || order.sellerId === me.id))
      return { screen: 'Order', params: { orderId } };
    return inbox;
  }
  if (typeof listingId === 'string' && listingId.length <= 200) {
    const listing = state.listings.find((l) => l.id === listingId);
    if (
      listing?.published &&
      listing.hostelId === me.hostelId &&
      state.hostels.some((h) => h.id === me.hostelId && h.active)
    )
      return { screen: 'Product', params: { listingId } };
  }
  return inbox;
}

export function notificationVisible(data: unknown, state: Marketplace): boolean {
  if (
    !state.onboarded ||
    !state.people.some((person) => person.id === state.currentUserId) ||
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data)
  )
    return false;
  const recipient = (data as Record<string, unknown>).recipientUserId;
  if (recipient !== undefined) return recipient === state.currentUserId;
  return notificationTarget(data, state).screen !== 'Inbox';
}
