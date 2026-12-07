import React, { createContext, useContext, useEffect, useState } from 'react';
import { useMe, useStore } from './Store';
type Item = { listingId: string; quantity: number };
const Context = createContext<{
  items: Item[];
  change: (id: string, delta: number) => string | null;
  clear: () => void;
  prepareRepeat: (items: Item[], notices: string[]) => string | null;
  notices: string[];
} | null>(null);
export function CartProvider({ children }: React.PropsWithChildren) {
  const [items, setItems] = useState<Item[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const { state } = useStore();
  const me = useMe();
  const activeHostel = state.hostels.some((h) => h.id === me.hostelId && h.active);
  useEffect(() => {
    setItems([]);
    setNotices([]);
  }, [me.id, me.hostelId, activeHostel]);
  function change(id: string, delta: number) {
    if (delta > 0 && !activeHostel) return 'New orders are paused for your hostel.';
    const listing = state.listings.find((l) => l.id === id);
    if (!listing) return 'This item is unavailable.';
    if (listing.hostelId !== me.hostelId) return 'This item is unavailable in your hostel.';
    const sellerId = items.length
      ? state.listings.find((l) => l.id === items[0].listingId)?.sellerId
      : null;
    if (delta > 0 && sellerId && sellerId !== listing.sellerId)
      return 'Your bag contains another seller’s items. Place that order or empty the bag first.';
    const quantity = (items.find((i) => i.listingId === id)?.quantity ?? 0) + delta;
    if (delta > 0 && quantity > listing.stock) return 'That is all the available stock.';
    setItems((previous) => [
      ...previous.filter((i) => i.listingId !== id),
      ...(quantity > 0 ? [{ listingId: id, quantity }] : []),
    ]);
    return null;
  }
  return (
    <Context.Provider
      value={{
        items: activeHostel ? items : [],
        change,
        notices,
        prepareRepeat: (next, warnings) => {
          if (!activeHostel) return 'New orders are paused for your hostel.';
          if (items.length)
            return 'Your bag already has items. Place that order or empty the bag before repeating an order.';
          setItems(next);
          setNotices(warnings);
          return null;
        },
        clear: () => {
          setItems([]);
          setNotices([]);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useCart() {
  const value = useContext(Context);
  if (!value) throw new Error('CartProvider missing');
  return value;
}
