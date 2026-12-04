import type { Marketplace, Order } from './marketplace.ts';

export type SellerTrust = {
  completed: number;
  reviewCount: number;
  average: number | null;
  established: boolean;
  wellReviewed: boolean;
};
export function sellerTrust(state: Marketplace, sellerId: string): SellerTrust {
  const reviews = state.reviews.filter((r) => r.sellerId === sellerId);
  const completed = state.orders.filter(
    (o) => o.sellerId === sellerId && o.status === 'completed',
  ).length;
  const raw = reviews.length ? reviews.reduce((n, r) => n + r.stars, 0) / reviews.length : null;
  const average = raw === null ? null : Math.round(raw * 10) / 10;
  return {
    completed,
    reviewCount: reviews.length,
    average,
    established: completed >= 10,
    wellReviewed: reviews.length >= 5 && (raw ?? 0) >= 4.5,
  };
}
export function repeatOrder(state: Marketplace, order: Order) {
  const me = state.people.find((p) => p.id === state.currentUserId);
  const seller = state.people.find((p) => p.id === order.sellerId);
  if (!me || order.buyerId !== me.id || order.status !== 'completed')
    throw new Error('Repeat one of your completed purchases.');
  if (!seller || seller.hostelId !== me.hostelId || seller.suspended || !seller.open)
    throw new Error('This seller is not currently accepting orders in your hostel.');
  const notices: string[] = [];
  const items = order.lines.flatMap((line) => {
    const l = state.listings.find(
      (l) =>
        l.id === line.listingId &&
        l.sellerId === seller.id &&
        l.hostelId === me.hostelId &&
        l.published &&
        l.stock > 0,
    );
    if (!l) {
      notices.push(`${line.name} is unavailable and was left out.`);
      return [];
    }
    const quantity = Math.min(line.quantity, l.stock);
    if (quantity !== line.quantity) notices.push(`${l.name}: quantity reduced to ${quantity}.`);
    if (l.price !== line.price)
      notices.push(`${l.name}: the price has changed. Review the current price.`);
    return [{ listingId: l.id, quantity }];
  });
  if (!items.length) throw new Error('None of these items are currently available.');
  return { items, notices };
}
