import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import { backend, clearPhotoCache, hydratePhotos, uploadPhoto } from '../services/backend';
import type { Command, Listing, Marketplace, PageCursor } from '../domain/marketplace';
import type { Recommendation } from '../domain/recommendations';
import { Context, type Result } from './context';
import { unregisterNotifications } from '../services/notifications';
import { secureStorage } from '../services/secureStorage';
import { commandIntent, pendingKey, readPending } from '../services/pendingCommand';
import { clearDiagnostics, flushDiagnostics, reportDiagnostic } from '../services/diagnostics';
import { mergeSnapshot } from './mergeSnapshot';

const empty = (): Marketplace => ({
  version: 1,
  currentUserId: '',
  onboarded: false,
  hostels: [],
  people: [],
  listings: [],
  orders: [],
  reviews: [],
  messages: [],
  reports: [],
  follows: [],
  notifications: [],
});
export function LiveStoreProvider({ children }: React.PropsWithChildren) {
  const [state, setState] = useState<Marketplace>(empty);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!backend);
  const [storageError, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverOffset, setOffset] = useState(0);
  const generation = useRef(0);
  const sequence = useRef(0);
  const currentUser = useRef('');
  const locked = useRef(false);
  const latest = useRef(state);
  latest.current = state;
  const apply = useCallback(async (raw: Marketplace, epoch: number, seq: number) => {
    const receivedAt = Date.now();
    const hydrated = await hydratePhotos(raw).catch(() => ({
      ...raw,
      listings: raw.listings.map((l) => ({ ...l, photoPath: l.photo, photo: '' })),
    }));
    if (epoch !== generation.current || seq !== sequence.current) return;
    const next = mergeSnapshot(latest.current, hydrated);
    latest.current = next;
    setState(next);
    setOffset(raw.serverNow ? raw.serverNow - receivedAt : 0);
    setError('');
    void flushDiagnostics();
  }, []);
  const refresh = useCallback(async () => {
    if (!backend || !currentUser.current || locked.current) return;
    const epoch = generation.current;
    const seq = ++sequence.current;
    const { data, error } = await backend.rpc('hb_snapshot_v2').then(
      (result) => result,
      () => ({ data: null, error: true }),
    );
    if (epoch !== generation.current) return;
    if (error) {
      reportDiagnostic('refresh_failed');
      setError('Could not refresh. Check your connection and tap Retry.');
      return;
    }
    await apply(data as Marketplace, epoch, seq);
  }, [apply]);
  const loadPage = useCallback(
    async (collection: 'listings' | 'orders', cursor: PageCursor | null, filters = {}) => {
      if (!backend || !currentUser.current) throw new Error('Sign in to continue.');
      const epoch = generation.current;
      const revision = sequence.current;
      const { data, error } = await backend.rpc('hb_page_v2', {
        collection,
        page_size: 20,
        cursor_time: cursor?.time ?? null,
        cursor_id: cursor?.id ?? null,
        cursor_value: cursor?.value ?? null,
        ...filters,
      });
      if (error) throw new Error('Could not load this page. Check your connection and retry.');
      if (epoch !== generation.current || revision !== sequence.current)
        throw new Error('Your data changed. Refresh this page and try again.');
      const hydrated =
        collection === 'listings'
          ? await hydratePhotos({ ...latest.current, listings: data.items })
          : null;
      if (epoch !== generation.current || revision !== sequence.current)
        throw new Error('Your data changed. Refresh this page and try again.');
      const items = hydrated?.listings ?? data.items;
      const merged = new Map(latest.current[collection].map((item) => [item.id, item]));
      for (const item of items) merged.set(item.id, item);
      const next = { ...latest.current, [collection]: [...merged.values()] } as Marketplace;
      latest.current = next;
      setState(next);
      return {
        ids: data.items.map((item: { id: string }) => item.id),
        nextCursor: data.nextCursor,
      };
    },
    [],
  );
  const loadRecommendations = useCallback(async (): Promise<Recommendation[]> => {
    if (!backend || !currentUser.current) throw new Error('Sign in to continue.');
    const epoch = generation.current;
    const revision = sequence.current;
    const { data, error } = await backend.rpc('hb_recommendations_v1');
    if (error) throw new Error('Suggestions are unavailable. You can still browse all food below.');
    const rows = data as (Listing & { reason: string })[];
    const hydrated = await hydratePhotos({ ...latest.current, listings: rows });
    if (epoch !== generation.current || revision !== sequence.current)
      throw new Error('Your data changed. Try again.');
    const merged = new Map(latest.current.listings.map((item) => [item.id, item]));
    for (const item of hydrated.listings) merged.set(item.id, item);
    const next = { ...latest.current, listings: [...merged.values()] };
    latest.current = next;
    setState(next);
    return rows.map(({ id, reason }) => ({ id, reason }));
  }, []);
  const loadDetail = useCallback(async (collection: 'listings' | 'orders', id: string) => {
    if (!backend || !currentUser.current) return;
    const epoch = generation.current;
    const revision = sequence.current;
    const { data, error } = await backend.rpc('hb_detail_v1', { collection, target_id: id });
    if (error) throw new Error('Could not load details. Check your connection and retry.');
    if (epoch !== generation.current || revision !== sequence.current) return;
    if (!data) {
      const next = {
        ...latest.current,
        [collection]: latest.current[collection].filter((row) => row.id !== id),
      } as Marketplace;
      latest.current = next;
      setState(next);
      return;
    }
    const hydrated =
      collection === 'listings'
        ? await hydratePhotos({ ...latest.current, listings: [data] })
        : null;
    if (epoch !== generation.current || revision !== sequence.current) return;
    const item = hydrated?.listings[0] ?? data;
    const next = {
      ...latest.current,
      [collection]: [...latest.current[collection].filter((row) => row.id !== id), item],
    } as Marketplace;
    latest.current = next;
    setState(next);
  }, []);
  useEffect(() => {
    if (!backend) return;
    let alive = true;
    const load = async (next: Session | null) => {
      if (!alive) return;
      if (next?.user.id === currentUser.current && currentUser.current) {
        setSession(next);
        return;
      }
      const epoch = ++generation.current;
      ++sequence.current;
      currentUser.current = next?.user.id ?? '';
      clearDiagnostics();
      setSession(next);
      setState(empty());
      clearPhotoCache();
      setReady(!next);
      setError('');
      if (!next) return;
      const { error } = await backend!.rpc('hb_bootstrap').then(
        (result) => result,
        () => ({ error: { message: 'Could not connect. Check your connection and tap Retry.' } }),
      );
      if (!alive || epoch !== generation.current) return;
      if (error) {
        setError(error.message);
        setReady(true);
        return;
      }
      await refresh();
      if (alive && epoch === generation.current) setReady(true);
    };
    backend.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) {
          setError('Saved sign-in could not be loaded. Sign in again.');
          setReady(true);
        } else void load(data.session);
      })
      .catch(() => {
        if (alive) {
          setError('Saved sign-in could not be loaded. Try again.');
          setReady(true);
        }
      });
    const {
      data: { subscription },
    } = backend.auth.onAuthStateChange((_event, next) => {
      setTimeout(() => void load(next), 0);
    });
    const foreground = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        backend!.auth.startAutoRefresh();
        void refresh();
      } else backend!.auth.stopAutoRefresh();
    });
    return () => {
      alive = false;
      ++generation.current;
      subscription.unsubscribe();
      foreground.remove();
    };
  }, [refresh]);
  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' || AppState.currentState === null) void refresh();
    }, 30000);
    const me = state.people.find((p) => p.id === state.currentUserId);
    const channel =
      backend && me?.hostelId
        ? backend
            .channel(`hostel-${me.hostelId}`)
            .on(
              'postgres_changes',
              {
                event: 'UPDATE',
                schema: 'public',
                table: 'hb_changes',
                filter: `hostel_id=eq.${me.hostelId}`,
              },
              () => {
                void refresh();
              },
            )
            .subscribe()
        : null;
    return () => {
      clearInterval(timer);
      if (channel) void backend!.removeChannel(channel);
    };
  }, [session?.user.id, state.people.find((p) => p.id === state.currentUserId)?.hostelId, refresh]);
  async function run(command: Command): Promise<Result> {
    if (!backend || !currentUser.current) return { ok: false, error: 'Sign in to continue.' };
    if (locked.current)
      return { ok: false, error: 'Please wait for the current action to finish.' };
    locked.current = true;
    setBusy(true);
    const epoch = generation.current;
    const seq = ++sequence.current;
    const storageKey = pendingKey(currentUser.current);
    try {
      const signature = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        commandIntent(command),
      );
      let entry = readPending(await secureStorage.getItem(storageKey));
      const recoveringDifferentAction = Boolean(entry && entry.intent !== signature);
      if (!entry) {
        let payload: unknown = command;
        if (command.type === 'listing') {
          const listing = command.listing;
          const path = listing.photo.startsWith('data:')
            ? await uploadPhoto(listing.photo, currentUser.current)
            : listing.photoPath;
          if (!path) throw new Error('Choose a product photo before publishing.');
          payload = { ...command, listing: { ...listing, photo: path } };
        } else if (command.type === 'request') {
          payload = {
            ...command,
            items: command.items.map((item) => ({
              ...item,
              expectedPrice: latest.current.listings.find((l) => l.id === item.listingId)?.price,
            })),
          };
        }
        entry = {
          id: Crypto.randomUUID(),
          command: payload,
          intent: signature,
          createdAt: Date.now(),
        };
        await secureStorage.setItem(storageKey, JSON.stringify(entry));
      }
      if (epoch !== generation.current)
        return {
          ok: false,
          error: 'Your sign-in changed. Sign in again to confirm the saved action.',
        };
      const { data, error } = await backend.rpc('hb_command_v2', {
        command: entry.command,
        request_id: entry.id,
      });
      if (epoch !== generation.current)
        return { ok: false, error: 'Your sign-in changed. Refresh before continuing.' };
      if (error) {
        reportDiagnostic('command_uncertain');
        throw new Error(
          'Could not confirm the action. Check your connection, then retry the same action safely.',
        );
      }
      if (!data?.ok) {
        await secureStorage.removeItem(storageKey);
        return { ok: false, error: data?.error ?? 'The request was rejected. Please refresh.' };
      }
      await secureStorage.removeItem(storageKey);
      await apply(data.state as Marketplace, epoch, seq);
      if (recoveringDifferentAction)
        return {
          ok: false,
          error:
            'Your previous action is now confirmed. Review the updated screen, then try this action again.',
        };
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Network request failed. Try again.',
      };
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function signOut() {
    if (!backend) return;
    await unregisterNotifications();
    const { error } = await backend.auth.signOut({ scope: 'local' });
    if (error) throw new Error('Sign-out failed. Please try again.');
    ++generation.current;
    currentUser.current = '';
    setSession(null);
    setState(empty());
    clearPhotoCache();
  }
  async function retryLoad() {
    if (backend && currentUser.current && !latest.current.people.length) {
      const { error } = await backend.rpc('hb_bootstrap');
      if (error) {
        setError(error.message);
        return;
      }
    }
    await refresh();
  }
  return (
    <Context.Provider
      value={{
        state,
        ready,
        storageError,
        mode: 'live',
        signedIn: Boolean(session),
        busy,
        run,
        refresh,
        loadPage,
        loadRecommendations,
        loadDetail,
        serverOffset,
        retrySave: () => void retryLoad(),
        signOut,
        switchDemoUser: () => {},
        reset: () => {},
      }}
    >
      {children}
    </Context.Provider>
  );
}
