import React, { useContext, useEffect, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import { appMode } from '../config';
import { LiveStoreProvider } from './LiveStore';
import { Context, type Result } from './context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import {
  expireOrders,
  person,
  transact,
  type Command,
  type Marketplace,
} from '../domain/marketplace';
import { seed } from '../domain/seed';

const KEY = 'hostelbite.demo.v1';
export const uid = () => Crypto.randomUUID();

export function StoreProvider({ children }: React.PropsWithChildren) {
  return appMode === 'demo' ? (
    <DemoStoreProvider>{children}</DemoStoreProvider>
  ) : (
    <LiveStoreProvider>{children}</LiveStoreProvider>
  );
}
function DemoStoreProvider({ children }: React.PropsWithChildren) {
  const [state, setState] = useState<Marketplace>(seed);
  const latest = useRef(state);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const writes = useRef(Promise.resolve());
  function save(next: Marketplace) {
    writes.current = writes.current.then(async () => {
      try {
        await AsyncStorage.setItem(KEY, JSON.stringify(next));
        setStorageError('');
      } catch {
        setStorageError(
          'Changes are only in memory. Device storage is unavailable. Retry saving before closing the app.',
        );
      }
    });
  }
  function commit(next: Marketplace) {
    latest.current = next;
    setState(next);
    save(next);
  }
  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw) as Marketplace;
        if (
          parsed.version !== 1 ||
          !Array.isArray(parsed.people) ||
          !Array.isArray(parsed.orders) ||
          !Array.isArray(parsed.listings) ||
          !Array.isArray(parsed.hostels) ||
          !Array.isArray(parsed.reviews) ||
          !Array.isArray(parsed.messages) ||
          !Array.isArray(parsed.reports) ||
          !Array.isArray(parsed.follows) ||
          !parsed.people.some((p) => p.id === parsed.currentUserId)
        )
          throw new Error('Invalid save');
        const next = expireOrders(parsed, Date.now());
        latest.current = next;
        setState(next);
      })
      .catch(() => {
        if (!cancelled)
          setStorageError(
            'Saved demo data could not be loaded. A fresh demo is shown; reset it from Profile to start again.',
          );
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const tick = () => {
      const next = expireOrders(latest.current, Date.now());
      if (next !== latest.current) commit(next);
    };
    tick();
    const timer = setInterval(tick, 5000);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [ready]);
  async function run(command: Command): Promise<Result> {
    try {
      commit(transact(latest.current, latest.current.currentUserId, command, Date.now()));
      return { ok: true };
    } catch (error) {
      const expired = expireOrders(latest.current, Date.now());
      if (expired !== latest.current) commit(expired);
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      };
    }
  }
  return (
    <Context.Provider
      value={{
        state,
        mode: 'demo',
        signedIn: true,
        busy: false,
        serverOffset: 0,
        refresh: async () => {},
        signOut: async () => {},
        ready,
        storageError,
        run,
        switchDemoUser: (id) => {
          person(latest.current, id);
          commit({ ...latest.current, currentUserId: id });
        },
        reset: () => commit(seed()),
        retrySave: () => save(latest.current),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useStore() {
  const value = useContext(Context);
  if (!value) throw new Error('StoreProvider missing');
  return value;
}
export const useMe = () => {
  const { state } = useStore();
  return person(state, state.currentUserId);
};
