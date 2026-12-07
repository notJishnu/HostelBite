import type { Marketplace } from '../domain/marketplace.ts';

// Keep previously loaded pages during background revalidation, but never carry
// cached content across accounts/hostels or preserve an absent active order.
export function mergeSnapshot(previous: Marketplace, incoming: Marketplace): Marketplace {
  const oldMe = previous.people.find((p) => p.id === previous.currentUserId);
  const me = incoming.people.find((p) => p.id === incoming.currentUserId);
  if (!me || previous.currentUserId !== incoming.currentUserId || oldMe?.hostelId !== me.hostelId)
    return incoming;
  const people = new Set(incoming.people.map((p) => p.id));
  const activeHostel = incoming.hostels.some((h) => h.id === me.hostelId && h.active);
  const listings = new Map(
    previous.listings
      .filter((l) => activeHostel && l.hostelId === me.hostelId && people.has(l.sellerId))
      .map((l) => [l.id, l]),
  );
  const orders = new Map(
    previous.orders
      .filter(
        (o) =>
          o.status !== 'pending' &&
          o.status !== 'accepted' &&
          (o.buyerId === me.id || o.sellerId === me.id),
      )
      .map((o) => [o.id, o]),
  );
  for (const item of incoming.listings) listings.set(item.id, item);
  for (const item of incoming.orders) orders.set(item.id, item);
  return { ...incoming, listings: [...listings.values()], orders: [...orders.values()] };
}
