import type { Marketplace } from './marketplace.ts';
export type Recommendation = { id: string; reason: string };
/** Demo equivalent of the authenticated RPC. Never infer preferences from other buyers. */
export function recommendFood(state: Marketplace): Recommendation[] {
  const me = state.people.find((p) => p.id === state.currentUserId);
  if (!me || !state.hostels.some((h) => h.id === me.hostelId && h.active)) return [];
  const saved = new Set(
    (state.favorites ?? []).filter((f) => f.userId === me.id).map((f) => f.listingId),
  );
  const bought = new Set(
    state.orders
      .filter((o) => o.buyerId === me.id && o.status === 'completed')
      .flatMap((o) => o.lines.map((l) => l.listingId)),
  );
  return state.listings
    .flatMap((item) => {
      const seller = state.people.find((p) => p.id === item.sellerId);
      if (
        item.hostelId !== me.hostelId ||
        item.sellerId === me.id ||
        !item.published ||
        item.stock < 1 ||
        !seller?.open ||
        seller.suspended
      )
        return [];
      const rank = saved.has(item.id)
        ? 3
        : state.follows.includes(`${me.id}:${item.sellerId}`)
          ? 2
          : bought.has(item.id)
            ? 1
            : 0;
      return [
        {
          id: item.id,
          name: item.name,
          rank,
          reason:
            rank === 3
              ? 'Saved by you'
              : rank === 2
                ? 'From a seller you follow'
                : rank === 1
                  ? 'You’ve ordered this before'
                  : 'Available in your hostel',
        },
      ];
    })
    .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .slice(0, 4)
    .map(({ id, reason }) => ({ id, reason }));
}
