import { createContext } from 'react';
import type { Marketplace, Command } from '../domain/marketplace';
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
  serverOffset: number;
};
export const Context = createContext<Store | null>(null);
