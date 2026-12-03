import type { Marketplace } from '../domain/marketplace.ts';

export type NotificationTarget =
  | { screen: 'Order'; params: { orderId: string } }
  | { screen: 'Product'; params: { listingId: string } }
  | { screen: 'Inbox' };

// Push payloads are hints, never navigation URLs or evidence of authorization.
export function notificationTarget(data: unknown, state: Marketplace): NotificationTarget {
  const inbox = { screen: 'Inbox' } as const;
  if (!data || typeof data !== 'object' || Array.isArray(data) || !state.onboarded) return inbox;
  const { orderId, listingId } = data as Record<string, unknown>;
  const me = state.people.find((p) => p.id === state.currentUserId);
  if (!me) return inbox;
  if (typeof orderId === 'string' && orderId.length <= 200) {
    const order = state.orders.find((o) => o.id === orderId);
    if (order && (order.buyerId === me.id || order.sellerId === me.id))
      return { screen: 'Order', params: { orderId } };
    return inbox;
  }
  if (typeof listingId === 'string' && listingId.length <= 200) {
    const listing = state.listings.find((l) => l.id === listingId);
    if (listing?.published && listing.hostelId === me.hostelId)
      return { screen: 'Product', params: { listingId } };
  }
  return inbox;
}
