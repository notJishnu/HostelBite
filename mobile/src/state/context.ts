import { createContext } from 'react';
import type { Marketplace, Command, PageCursor } from '../domain/marketplace';
export type Result = { ok: true } | { ok: false; error: string };
export type Store = {
  state: Marketplace;
  ready: boolean;
  storageError: string;
  mode: 'live' | 'demo';
  signedIn: boolean;
  busy: boolean;
  run: (command: Command) => Promise<Result>;
  switchDemoUser: (id: string) => void;
  reset: () => void;
  retrySave: () => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  loadPage?: (
    collection: 'listings' | 'orders',
    cursor: PageCursor | null,
    filters?: {
      search_text?: string;
      category_filter?: string | null;
      max_price?: number | null;
      upi_only?: boolean;
      sort_by?: 'name' | 'price_asc' | 'price_desc';
      order_role?: 'buying' | 'selling';
    },
  ) => Promise<{ ids: string[]; nextCursor: PageCursor | null }>;
  serverOffset: number;
  loadRecommendations?: () => Promise<import('../domain/recommendations').Recommendation[]>;
  loadDetail?: (collection: 'listings' | 'orders', id: string) => Promise<void>;
};
export const Context = createContext<Store | null>(null);
