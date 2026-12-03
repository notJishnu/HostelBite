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
    sort_by?: 'name' | 'price_asc' | 'price_desc';
    order_role?: 'buying' | 'selling';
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
  const depth = useRef(1);
  const queryKey = useRef('');
  useEffect(() => {
    const epoch = ++generation.current;
    lock.current = false;
    const nextKey = `${collection}:${state.currentUserId}:${filterKey}`;
    if (queryKey.current !== nextKey) {
      queryKey.current = nextKey;
      depth.current = 1;
      setIds([]);
      setCursor(null);
    }
    setError('');
    if (!loadPage) return;
    setLoading(true);
    const timer = setTimeout(
      () => {
        void (async () => {
          let next: PageCursor | null = null;
          const loaded: string[] = [];
          for (let pageNumber = 0; pageNumber < depth.current; pageNumber++) {
            const page = await loadPage(collection, next, JSON.parse(filterKey));
            if (epoch !== generation.current) return null;
            loaded.push(...page.ids);
            next = page.nextCursor;
            if (!next) break;
          }
          return { ids: [...new Set(loaded)], nextCursor: next };
        })()
          .then((page) => {
            if (!page || epoch !== generation.current) return;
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
      depth.current += 1;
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
