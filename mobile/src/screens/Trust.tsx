import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useNavigation, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import { money, type Listing, type Report } from '../domain/marketplace';
import { sellerTrust, type SellerTrust } from '../domain/retention';
import { useMe, useStore } from '../state/Store';
import { backend, hydratePhotos } from '../services/backend';
import {
  Button,
  Chip,
  Copy,
  Empty,
  Field,
  FoodPhoto,
  Heading,
  Notice,
  Page,
  common,
} from '../ui/components';
import { ReviewCard } from '../ui/Trust';
import { usePalette } from '../ui/theme';

function RetentionFood({ sellerId, saved = false }: { sellerId?: string; saved?: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const c = usePalette();
  const { state, mode } = useStore();
  const me = useMe();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const [items, setItems] = useState<Listing[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [limit, setLimit] = useState(20);
  const generation = useRef(0);
  const depth = useRef(1);
  const previousQuery = useRef('');
  const key = `${me.id}:${me.hostelId}:${sellerId}:${saved}`;
  useEffect(() => {
    const epoch = ++generation.current;
    let cancelled = false;
    if (previousQuery.current !== key) {
      previousQuery.current = key;
      depth.current = 1;
      setItems([]);
      setNext(null);
      setLimit(20);
    }
    setError('');
    if (mode === 'demo') return;
    setLoading(true);
    void (async () => {
      let cursor: string | null = null;
      const loaded: Listing[] = [];
      for (let page = 0; page < depth.current; page++) {
        const result = await backend!.rpc('hb_retention_food_v1', {
          seller_id: sellerId ?? null,
          saved_only: saved,
          after_id: cursor,
        });
        if (result.error) throw result.error;
        const data: { items: Listing[]; nextId: string | null } = result.data;
        if (cancelled) return null;
        loaded.push(...data.items);
        cursor = data.nextId;
        if (!cursor) break;
      }
      const hydrated = await hydratePhotos({ ...state, listings: loaded });
      return { items: hydrated.listings, cursor };
    })()
      .then((page) => {
        if (!page) return;
        if (!cancelled) {
          setItems(page.items);
          setNext(page.cursor);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load food. Check your connection and retry.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      if (generation.current === epoch) ++generation.current;
    };
  }, [key, mode, state.serverNow, retry]);
  const local = state.listings.filter(
    (l) =>
      l.hostelId === me.hostelId &&
      l.published &&
      !state.people.find((p) => p.id === l.sellerId)?.suspended &&
      (!sellerId || l.sellerId === sellerId) &&
      (!saved || state.favorites?.some((f) => f.userId === me.id && f.listingId === l.id)),
  );
  const food = mode === 'demo' ? local.slice(0, limit) : items;
  return (
    <View style={{ gap: 16 }}>
      {loading && <Copy accessibilityLiveRegion="polite">Loading food…</Copy>}
      {error ? (
        <>
          <Notice error text={error} />
          <Button title="Retry food" kind="outline" onPress={() => setRetry((n) => n + 1)} />
        </>
      ) : null}
      {!loading && !error && !food.length && (
        <Empty
          icon="heart"
          title={saved ? 'Keep your favorites close' : 'No food listed right now'}
          text={
            saved
              ? 'Save food from a product page to find it here later.'
              : 'Follow this seller for new-food alerts. Stock and shop hours can change.'
          }
        />
      )}
      <View style={{ flexDirection: saved ? 'row' : 'column', flexWrap: 'wrap', gap: 12 }}>
        {food.map((l) =>
          saved ? (
            <Pressable
              key={l.id}
              accessibilityRole="button"
              accessibilityLabel={`View ${l.name}`}
              onPress={() => nav.navigate('Product', { listingId: l.id })}
              style={{
                width: width >= 360 && fontScale <= 1.3 ? '47%' : '100%',
                flexGrow: 1,
                backgroundColor: c.surface,
                borderRadius: 16,
                padding: 10,
                gap: 6,
              }}
            >
              <FoodPhoto item={l} height={130} />
              <Copy bold>{l.name}</Copy>
              <Copy muted>{money(l.price)} per pack</Copy>
            </Pressable>
          ) : (
            <View key={l.id} style={{ gap: 10 }}>
              <FoodPhoto item={l} height={150} />
              <Copy size={18} bold>
                {l.name}
              </Copy>
              <Copy muted>
                {money(l.price)} per pack · {l.stock} available
              </Copy>
              <Button
                title={`View ${l.name}`}
                kind="outline"
                onPress={() => nav.navigate('Product', { listingId: l.id })}
              />
            </View>
          ),
        )}
      </View>
      {(next || (mode === 'demo' && local.length > limit)) && (
        <Button
          title="Load more food"
          kind="outline"
          disabled={loading}
          onPress={async () => {
            if (mode === 'demo') {
              setLimit(limit + 20);
              return;
            }
            const epoch = generation.current;
            setLoading(true);
            setError('');
            try {
              const { data, error } = await backend!.rpc('hb_retention_food_v1', {
                seller_id: sellerId ?? null,
                saved_only: saved,
                after_id: next,
              });
              if (error) throw error;
              const hydrated = await hydratePhotos({ ...state, listings: data.items });
              if (epoch !== generation.current) return;
              setItems((old) => [
                ...new Map([...old, ...hydrated.listings].map((l) => [l.id, l])).values(),
              ]);
              setNext(data.nextId);
              depth.current += 1;
            } catch {
              if (epoch === generation.current)
                setError('Could not load more food. Retry when connected.');
            } finally {
              if (epoch === generation.current) setLoading(false);
            }
          }}
        />
      )}
    </View>
  );
}

export function SellerScreen({ route }: { route: RouteProp<RootRoutes, 'Seller'> }) {
  const { state, mode, run } = useStore();
  const me = useMe();
  const c = usePalette();
  const activeHostel = state.hostels.some((h) => h.id === me.hostelId && h.active);
  const seller = state.people.find(
    (p) => p.id === route.params.sellerId && p.hostelId === me.hostelId,
  );
  const [trust, setTrust] = useState<SellerTrust | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [sort, setSort] = useState<'Newest' | 'Highest rated' | 'Lowest rated'>('Newest');
  const [reviewLimit, setReviewLimit] = useState(10);
  useEffect(() => {
    let cancelled = false;
    setTrust(null);
    setError('');
    if (mode === 'demo' || !activeHostel) return;
    void Promise.resolve(backend!.rpc('hb_seller_trust_v1', { seller_id: route.params.sellerId }))
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError('Seller history could not be loaded. Retry when connected.');
        else setTrust(data);
      })
      .catch(() => {
        if (!cancelled) setError('Seller history could not be loaded. Retry when connected.');
      });
    return () => {
      cancelled = true;
    };
  }, [activeHostel, me.id, me.hostelId, route.params.sellerId, state.serverNow, retry, mode]);
  if (!activeHostel)
    return (
      <Page>
        <Empty
          title="Marketplace paused"
          text="Seller profiles will return when your hostel reopens."
        />
      </Page>
    );
  if (!seller)
    return (
      <Page>
        <Empty title="Seller unavailable" text="This seller is not available in your hostel." />
      </Page>
    );
  const stats = mode === 'demo' ? sellerTrust(state, seller.id) : trust;
  const reviews = state.reviews
    .filter((r) => r.sellerId === seller.id)
    .sort((a, b) =>
      sort === 'Newest'
        ? (b.createdAt ?? 0) - (a.createdAt ?? 0)
        : sort === 'Highest rated'
          ? b.stars - a.stars
          : a.stars - b.stars,
    );
  const following = state.follows.includes(`${me.id}:${seller.id}`);
  return (
    <Page>
      <Heading
        title={seller.name}
        subtitle={`${state.hostels.find((h) => h.id === seller.hostelId)?.name ?? 'Your hostel'} · Room ${seller.room}`}
      />
      <Copy bold style={{ color: seller.open && !seller.suspended ? c.green : c.muted }}>
        {seller.suspended ? 'Selling unavailable' : seller.open ? 'Open for orders' : 'Shop closed'}
      </Copy>
      <Copy>Pay at pickup · {seller.payment}</Copy>
      {seller.id !== me.id && (
        <Button
          title={following ? 'Unfollow seller' : 'Follow seller'}
          kind="outline"
          icon={following ? 'check' : 'bell'}
          onPress={async () => {
            const result = await run({ type: 'follow', sellerId: seller.id });
            if (!result.ok) setError(result.error);
          }}
        />
      )}
      <Copy size={22} bold>
        Pickup history
      </Copy>
      {stats ? (
        <>
          <Copy>
            {stats.completed} completed pickups · {stats.reviewCount} reviews
          </Copy>
          <Copy bold>
            {stats.average === null
              ? 'No ratings yet'
              : `${Number(stats.average).toFixed(1)} / 5 average rating`}
          </Copy>
          {stats.established && <Notice text="Established seller · 10 or more completed pickups" />}
          {stats.wellReviewed && (
            <Notice text="Well reviewed · at least 5 reviews averaging 4.5 or higher" />
          )}
          {!stats.established && !stats.wellReviewed && (
            <Copy muted>Building a pickup history. No reliability badge yet.</Copy>
          )}
          <Copy size={13} muted>
            Badges reflect recorded activity. They do not certify food safety. Check packaging and
            dates before paying.
          </Copy>
        </>
      ) : !error ? (
        <Copy>Loading seller history…</Copy>
      ) : null}
      {error ? (
        <>
          <Notice error text={error} />
          <Button
            title="Retry seller history"
            kind="outline"
            onPress={() => setRetry((n) => n + 1)}
          />
        </>
      ) : null}
      <Copy size={22} bold>
        Food from this seller
      </Copy>
      <RetentionFood sellerId={seller.id} />
      <Heading title="Buyer reviews" subtitle="Only completed purchases can be reviewed." />
      {reviews.length > 0 && (
        <>
          <View style={common.wrap}>
            {['Newest', 'Highest rated', 'Lowest rated'].map((x) => (
              <Chip
                key={x}
                title={x}
                selected={sort === x}
                onPress={() => {
                  setSort(x as typeof sort);
                  setReviewLimit(10);
                }}
              />
            ))}
          </View>
          {[5, 4, 3, 2, 1].map((n) => (
            <Copy key={n} size={14} muted>
              {n} stars: {reviews.filter((r) => r.stars === n).length}
            </Copy>
          ))}
        </>
      )}
      {!reviews.length && (
        <Copy muted>No reviews yet. Ratings will appear after completed pickups.</Copy>
      )}
      {reviews.slice(0, reviewLimit).map((r) => (
        <ReviewCard key={r.orderId} review={r} />
      ))}
      {reviews.length > reviewLimit && (
        <Button
          title="Show more reviews"
          kind="outline"
          onPress={() => setReviewLimit(reviewLimit + 10)}
        />
      )}
    </Page>
  );
}

export function SavedScreen() {
  const { state } = useStore();
  const me = useMe();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const [tab, setTab] = useState<'Food' | 'Sellers'>('Food');
  if (!state.hostels.some((h) => h.id === me.hostelId && h.active))
    return (
      <Page>
        <Empty
          title="Marketplace paused"
          text="Your saved items will return when your hostel reopens."
        />
      </Page>
    );
  const sellers = state.people.filter(
    (p) => p.hostelId === me.hostelId && state.follows.includes(`${me.id}:${p.id}`),
  );
  return (
    <Page>
      <Heading title="Saved for later" subtitle="Food you like and sellers you follow." />
      <View style={common.wrap}>
        {(['Food', 'Sellers'] as const).map((x) => (
          <Chip key={x} title={x} selected={tab === x} onPress={() => setTab(x)} />
        ))}
      </View>
      {tab === 'Food' ? (
        <RetentionFood saved />
      ) : sellers.length ? (
        sellers.map((p) => (
          <Button
            key={p.id}
            title={`${p.name} · Room ${p.room}`}
            kind="outline"
            onPress={() => nav.navigate('Seller', { sellerId: p.id })}
          />
        ))
      ) : (
        <Empty
          icon="users"
          title="Find your regulars"
          text="Follow a seller from their profile to find them here."
        />
      )}
    </Page>
  );
}

function ModerationCard({ report: r }: { report: Report }) {
  const { state, run, mode } = useStore();
  const me = useMe();
  const c = usePalette();
  const [resolution, setResolution] = useState(r.resolution ?? '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [details, setDetails] = useState<{
    title: string;
    author: string;
    text: string;
    reply?: string;
    hidden: boolean;
    stars?: number;
    price?: number;
    stock?: number;
  } | null>(null);
  const title = r.reviewOrderId
    ? 'Buyer review'
    : (state.listings.find((l) => l.id === r.listingId)?.name ?? 'Listing');
  async function decide(status: 'reviewing' | 'resolved' | 'dismissed') {
    const result = await run({ type: 'triageReport', reportId: r.id, status, resolution, note });
    setError(result.ok ? '' : result.error);
    if (result.ok) {
      setNote('');
      setFeedback('Report status saved.');
    }
  }
  return (
    <View style={{ gap: 12, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <Copy size={18} bold>
        {title}
      </Copy>
      <Copy bold>
        {r.status ?? (r.resolved ? 'resolved' : 'open')} · {r.category ?? 'Other'}
      </Copy>
      <Copy>{r.reason}</Copy>
      {r.createdAt ? (
        <Copy size={12} muted>
          {new Date(r.createdAt).toLocaleString('en-IN')}
        </Copy>
      ) : null}
      {r.resolution ? <Notice text={`Team response: ${r.resolution}`} /> : null}
      {me.admin && mode === 'demo' && (
        <>
          <Copy size={13} muted>
            Reported by {state.people.find((p) => p.id === r.reporterId)?.name ?? 'Student'}
          </Copy>
          <Button
            title="Inspect reported content"
            kind="outline"
            onPress={async () => {
              setError('');
              if (mode === 'demo') {
                const review = state.reviews.find((v) => v.orderId === r.reviewOrderId);
                const listing = state.listings.find((l) => l.id === r.listingId);
                setDetails(
                  review
                    ? {
                        title: 'Buyer review',
                        author:
                          state.people.find((p) => p.id === review.buyerId)?.name ?? 'Student',
                        text: review.text,
                        reply: review.reply,
                        hidden: false,
                        stars: review.stars,
                      }
                    : listing
                      ? {
                          title: listing.name,
                          author:
                            state.people.find((p) => p.id === listing.sellerId)?.name ?? 'Student',
                          text: listing.description,
                          hidden: !listing.published,
                          price: listing.price,
                          stock: listing.stock,
                        }
                      : null,
                );
                return;
              }
              const { data, error } = await backend!.rpc('hb_report_detail_v1', {
                report_id: r.id,
              });
              if (error) setError('Could not load reported content. Reconnect and retry.');
              else setDetails(data);
            }}
          />
          {details && (
            <View style={{ gap: 6 }}>
              <Copy bold>
                {details.title} · {details.author}
              </Copy>
              <Copy size={13} muted>
                {details.hidden ? 'Hidden by moderation' : 'Not hidden'}
                {details.stars ? ` · ${details.stars}/5` : ''}
                {details.price ? ` · ${money(details.price)}` : ''}
                {details.stock !== undefined ? ` · ${details.stock} in stock` : ''}
              </Copy>
              <Copy>{details.text || 'No written content.'}</Copy>
              {details.reply ? <Copy>Seller reply: {details.reply}</Copy> : null}
            </View>
          )}
          <Field
            label="Response visible to reporter"
            value={resolution}
            onChangeText={setResolution}
            maxLength={500}
            multiline
          />
          <Field
            label="Private team note"
            value={note}
            onChangeText={setNote}
            maxLength={1000}
            multiline
          />
          <Button title="Mark under review" kind="outline" onPress={() => decide('reviewing')} />
          <View style={common.wrap}>
            <Button
              title="Resolve report"
              kind="outline"
              disabled={resolution.trim().length < 3}
              onPress={() => decide('resolved')}
            />
            <Button
              title="Dismiss report"
              kind="outline"
              disabled={resolution.trim().length < 3}
              onPress={() => decide('dismissed')}
            />
          </View>
          <Button
            title={r.reviewOrderId ? 'Hide reported review' : 'Hide reported listing'}
            kind="danger"
            onPress={async () => {
              const result = await run(
                r.reviewOrderId
                  ? { type: 'moderateReview', orderId: r.reviewOrderId }
                  : { type: 'moderateListing', listingId: r.listingId!, hidden: true },
              );
              setError(result.ok ? '' : result.error);
              if (result.ok) {
                setDetails(null);
                setFeedback('Reported content hidden. Record the report decision next.');
              }
            }}
          />
          {r.events?.map((e, i) => (
            <Copy key={i} size={13} muted>
              {e.status} · {new Date(e.createdAt).toLocaleString('en-IN')}
              {e.note ? `\nPrivate note: ${e.note}` : ''}
            </Copy>
          ))}
        </>
      )}
      {error ? <Notice error text={error} /> : null}
      {feedback ? <Notice text={feedback} /> : null}
    </View>
  );
}
export function ReportsScreen() {
  const { state, mode } = useStore();
  const me = useMe();
  const demoAdmin = me.admin && mode === 'demo';
  const [closed, setClosed] = useState(false);
  const reports = state.reports.filter(
    (r) => (demoAdmin || r.reporterId === me.id) && r.resolved === closed,
  );
  return (
    <Page>
      <Heading
        title={demoAdmin ? 'Moderation queue' : 'My reports'}
        subtitle={
          demoAdmin
            ? 'Review issues, take action and explain the decision.'
            : 'Track reports and read the team’s response.'
        }
      />
      <View style={common.wrap}>
        <Chip title="Open" selected={!closed} onPress={() => setClosed(false)} />
        <Chip title="Closed" selected={closed} onPress={() => setClosed(true)} />
      </View>
      {!reports.length && (
        <Empty
          icon="shield"
          title={closed ? 'No closed reports' : 'No open reports'}
          text={
            demoAdmin
              ? 'Reports appear here when students flag food or reviews.'
              : 'Report a listing or review if you notice a problem.'
          }
        />
      )}
      {reports.map((r) => (
        <ModerationCard key={r.id} report={r} />
      ))}
    </Page>
  );
}
