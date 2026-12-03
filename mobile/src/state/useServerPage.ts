import { useEffect, useRef, useState } from 'react';
import { useStore } from './Store';
import type { PageCursor } from '../domain/marketplace';

export function useServerPage(
  collection: 'listings' | 'orders',
  filters: {
    search_text?: string;
    category_filter?: string | null;
    max_price?: number | null;
    upi_only?: boolean;
  } = {},
) {
  const { loadPage, state } = useStore();
  const filterKey = JSON.stringify(filters);
  const [ids, setIds] = useState<string[]>([]);
  const [cursor, setCursor] = useState<PageCursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const lock = useRef(false);
  useEffect(() => {
    const epoch = ++generation.current;
    lock.current = false;
    setIds([]);
    setCursor(null);
    setError('');
    if (!loadPage) return;
    setLoading(true);
    const timer = setTimeout(
      () => {
        void loadPage(collection, null, JSON.parse(filterKey))
          .then((page) => {
            if (epoch !== generation.current) return;
            setIds(page.ids);
            setCursor(page.nextCursor);
          })
          .catch(() => {
            if (epoch === generation.current)
              setError('Could not load results. Check your connection and retry.');
          })
          .finally(() => {
            if (epoch === generation.current) setLoading(false);
          });
      },
      collection === 'listings' ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      ++generation.current;
    };
  }, [loadPage, collection, filterKey, state.currentUserId, state.serverNow, retry]);
  async function more() {
    if (!loadPage || !cursor || lock.current || loading) return;
    const epoch = generation.current;
    lock.current = true;
    setLoading(true);
    setError('');
    try {
      const page = await loadPage(collection, cursor, JSON.parse(filterKey));
      if (epoch !== generation.current) return;
      setIds((old) => [...new Set([...old, ...page.ids])]);
      setCursor(page.nextCursor);
    } catch {
      if (epoch === generation.current) setError('Could not load more results. Try again.');
    } finally {
      if (epoch === generation.current) {
        lock.current = false;
        setLoading(false);
      }
    }
  }
  return {
    enabled: Boolean(loadPage),
    ids,
    loading,
    error,
    hasMore: Boolean(cursor),
    more,
    retry: () => setRetry((n) => n + 1),
  };
}
