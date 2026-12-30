import React, { useEffect, useRef, useState } from 'react';
import { FoodInformation } from '../ui/FoodInformation';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useNavigation, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import { categories, money, person, type Category } from '../domain/marketplace';
import { useMe, useStore, uid } from '../state/Store';
import { useCart } from '../state/Cart';
import {
  Button,
  Chip,
  Copy,
  Empty,
  Field,
  FoodPhoto,
  Heading,
  Icon,
  Notice,
  Page,
  common,
} from '../ui/components';
import { usePalette } from '../ui/theme';
import { useServerPage } from '../state/useServerPage';
import { ReportForm, ReviewCard } from '../ui/Trust';
import { BottomSheet } from '../ui/BottomSheet';
import { FoodCard } from '../ui/FoodCard';
import { fonts } from '../ui/theme';
import { Recommendations } from '../ui/Recommendations';
type Nav = NativeStackNavigationProp<RootRoutes>;

export function ExploreScreen() {
  const { state, mode, refresh } = useStore();
  const me = useMe();
  const c = usePalette();
  const nav = useNavigation<Nav>();
  const cart = useCart();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category | 'All'>('All');
  const [sort, setSort] = useState<'Name' | 'Price: low first' | 'Price: high first'>('Name');
  const [budget, setBudget] = useState(false);
  const [upi, setUpi] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<React.ComponentRef<typeof View>>(null);
  const [limit, setLimit] = useState(20);
  const page = useServerPage('listings', {
    search_text: search.trim(),
    category_filter: category === 'All' ? null : category,
    max_price: budget ? 5000 : null,
    upi_only: upi,
    sort_by: sort === 'Name' ? 'name' : sort === 'Price: low first' ? 'price_asc' : 'price_desc',
  });
  useEffect(() => setLimit(20), [search, category, sort, budget, upi]);
  const { width, fontScale } = useWindowDimensions();
  if (!state.hostels.some((h) => h.id === me.hostelId && h.active))
    return (
      <Page>
        <Empty
          title="Marketplace paused"
          text="New orders are paused in your hostel. You can still manage existing orders from Orders."
        />
        <Button title="Refresh" kind="outline" onPress={refresh} />
      </Page>
    );
  const singleColumn = width < 360 || fontScale > 1.3;
  const listings = state.listings
    .filter((l) => {
      const seller = person(state, l.sellerId);
      return (
        l.hostelId === me.hostelId &&
        (!page.enabled || page.ids.includes(l.id)) &&
        l.sellerId !== me.id &&
        l.published &&
        l.stock > 0 &&
        seller.open &&
        !seller.suspended &&
        (!budget || l.price <= 5000) &&
        (!upi || seller.payment !== 'Cash') &&
        (category === 'All' || l.category === category) &&
        `${l.name} ${seller.name}`.toLowerCase().includes(search.trim().toLowerCase())
      );
    })
    .sort((a, b) =>
      page.enabled
        ? page.ids.indexOf(a.id) - page.ids.indexOf(b.id)
        : sort === 'Price: low first'
          ? a.price - b.price || a.name.localeCompare(b.name)
          : sort === 'Price: high first'
            ? b.price - a.price || a.name.localeCompare(b.name)
            : a.name.localeCompare(b.name),
    );
  return (
    <Page>
      <View
        style={{
          backgroundColor: '#073D36',
          borderBottomLeftRadius: 48,
          borderBottomRightRadius: 48,
          padding: 16,
          gap: 14,
          marginTop: -20,
          marginHorizontal: -20,
        }}
      >
        <View style={common.between}>
          <View style={[common.row, { flex: 1 }]}>
            <Icon name="map-pin" color="#C5F378" />
            <View style={{ flex: 1 }}>
              <Copy size={12} style={{ color: '#D1E9E1' }}>
                Your hostel
              </Copy>
              <Copy bold style={{ color: '#FFFFFF' }}>
                {state.hostels.find((h) => h.id === me.hostelId)?.name}
              </Copy>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Saved food & sellers"
            onPress={() => nav.navigate('Saved')}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="heart" color="#073D36" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open bag"
            onPress={() => nav.navigate('Cart')}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shopping-cart" color="#073D36" />
            {cart.items.length > 0 && (
              <Copy
                size={11}
                bold
                style={{
                  position: 'absolute',
                  right: 2,
                  top: 0,
                  color: '#073D36',
                  backgroundColor: '#B7EF70',
                  borderRadius: 12,
                  paddingHorizontal: 4,
                }}
              >
                {cart.items.reduce((n, i) => n + i.quantity, 0)}
              </Copy>
            )}
          </Pressable>
        </View>
        <Field
          labelColor="#D1E9E1"
          label="Search food or sellers"
          placeholder="Search food or a seller"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingVertical: 4 }}
      >
        {(['All', ...categories] as const).map((cat, index) => (
          <Pressable
            key={cat}
            accessibilityRole="button"
            accessibilityState={{ selected: category === cat }}
            onPress={() => setCategory(cat)}
            style={{ alignItems: 'center', gap: 5, minWidth: 66, minHeight: 76 }}
          >
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: category === cat ? '#B7EF70' : '#F5E3AF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Copy size={25} style={{ lineHeight: 34 }}>
                {(['▦', '🥨', '🥤', '🍜', '🍪'] as const)[index]}
              </Copy>
            </View>
            <Copy size={12} bold style={{ textAlign: 'center' }}>
              {cat}
            </Copy>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ gap: 8 }}>
        <View style={common.between}>
          <Copy size={22} bold accessibilityRole="header" style={{ flex: 1 }}>
            Available now
          </Copy>
          <Button
            title={`Filters${budget || upi || sort !== 'Name' ? ' · active' : ''}`}
            kind="outline"
            icon="sliders"
            focusRef={filtersRef}
            onPress={() => setFiltersOpen(true)}
          />
        </View>
        {(budget || upi || sort !== 'Name') && (
          <Copy size={13} muted>
            {[budget && '₹50 or less', upi && 'Accepts UPI', sort !== 'Name' && sort]
              .filter(Boolean)
              .join(' · ')}
          </Copy>
        )}
      </View>
      <BottomSheet
        visible={filtersOpen}
        title="Find your next snack"
        onClose={() => setFiltersOpen(false)}
        returnFocusRef={filtersRef}
      >
        <Copy bold>Preferences</Copy>
        <View style={common.wrap}>
          <Chip title="₹50 or less" selected={budget} onPress={() => setBudget(!budget)} />
          <Chip title="Accepts UPI" selected={upi} onPress={() => setUpi(!upi)} />
        </View>
        <Copy bold>Sort food</Copy>
        <View style={{ gap: 8 }}>
          {(['Name', 'Price: low first', 'Price: high first'] as const).map((value) => (
            <Chip
              key={value}
              title={value}
              selected={sort === value}
              onPress={() => setSort(value)}
            />
          ))}
        </View>
        <Button title="Show food" onPress={() => setFiltersOpen(false)} />
        <Button
          title="Reset filters"
          kind="outline"
          onPress={() => {
            setBudget(false);
            setUpi(false);
            setSort('Name');
          }}
        />
      </BottomSheet>
      {page.loading && <Copy accessibilityLiveRegion="polite">Loading food…</Copy>}
      {Boolean(page.error) && (
        <>
          <Notice error text={page.error} />
          <Button title="Retry food search" kind="outline" onPress={page.retry} />
        </>
      )}
      {listings.length === 0 && !page.loading && !page.error ? (
        <View style={{ gap: 12 }}>
          <Empty
            icon="search"
            title={
              search || category !== 'All' || budget || upi
                ? 'No matching food'
                : 'No food available right now'
            }
            text="Only in-stock items from open sellers in your hostel appear here. Try clearing filters or refresh for new listings."
          />
          <Button
            title="Clear search and filters"
            kind="outline"
            onPress={() => {
              setSearch('');
              setCategory('All');
              setBudget(false);
              setUpi(false);
            }}
          />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {listings.slice(0, limit).map((item) => {
            const seller = person(state, item.sellerId);
            return (
              <View
                key={item.id}
                style={{
                  width: singleColumn ? '100%' : '48%',
                  flexGrow: 1,
                  maxWidth: singleColumn ? '100%' : '49%',
                }}
              >
                <FoodCard
                  item={item}
                  seller={seller}
                  onPress={() => nav.navigate('Product', { listingId: item.id })}
                />
              </View>
            );
          })}
        </View>
      )}
      {listings.length > limit && (
        <Button
          title={`Show more food (${listings.length - limit} remaining)`}
          kind="outline"
          onPress={() => setLimit(limit + 20)}
        />
      )}
      {page.hasMore && (
        <Button
          title="Load more matching food"
          kind="outline"
          disabled={page.loading}
          onPress={async () => {
            await page.more();
            setLimit((n) => n + 20);
          }}
        />
      )}
      {!search && category === 'All' && !budget && !upi && sort === 'Name' && <Recommendations />}
      {mode === 'demo' ? (
        <Notice text="Local demo · Sample people, hostels, and products. No real orders or payments are sent." />
      ) : (
        <Button title="Refresh available food" kind="outline" onPress={refresh} />
      )}
    </Page>
  );
}

export function ProductScreen({ route }: { route: RouteProp<RootRoutes, 'Product'> }) {
  const { width, fontScale } = useWindowDimensions();
  const { state, run, mode, loadDetail } = useStore();
  const me = useMe();
  const cart = useCart();
  const nav = useNavigation<Nav>();
  const c = usePalette();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);
  const activeHostel = state.hostels.some((h) => h.id === me.hostelId && h.active);
  const item = state.listings.find(
    (l) => l.id === route.params.listingId && l.hostelId === me.hostelId,
  );
  const [detailLoading, setDetailLoading] = useState(false);
  useEffect(() => {
    if (!loadDetail || !activeHostel) return;
    let cancelled = false;
    setDetailLoading(true);
    void loadDetail('listings', route.params.listingId)
      .catch(() => {
        if (!cancelled) setError('Could not load this item. Check your connection and reopen it.');
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [Boolean(item), activeHostel, loadDetail, route.params.listingId, state.serverNow]);
  if (!activeHostel)
    return (
      <Page>
        <Empty title="Marketplace paused" text="New orders are paused in your hostel." />
      </Page>
    );
  if (!item)
    return (
      <Page>
        <Empty
          title={detailLoading ? 'Loading item…' : 'Item unavailable'}
          text={error || 'This listing is no longer available in your hostel.'}
        />
      </Page>
    );
  const seller = person(state, item.sellerId);
  const reviews = state.reviews.filter((r) => r.sellerId === seller.id);
  const following = state.follows.includes(`${me.id}:${seller.id}`);
  const available =
    item.published && item.stock > 0 && seller.open && !seller.suspended && seller.id !== me.id;
  const contact = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      setError('Could not open that app. Check whether it is installed.');
    }
  };
  return (
    <Page>
      <View style={{ backgroundColor: c.surface, borderRadius: 24, padding: 12 }}>
        <FoodPhoto item={item} height={Math.min(320, Math.max(180, width * 0.65))} />
      </View>
      <Heading title={item.name} subtitle={item.description} />
      <View style={common.between}>
        <Copy size={30} bold>
          {money(item.price)}
          <Copy muted> / pack</Copy>
        </Copy>
        <Copy style={{ color: available ? c.green : c.danger }}>
          {available ? `${item.stock} available` : 'Unavailable'}
        </Copy>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          flexWrap: fontScale > 1.3 ? 'wrap' : 'nowrap',
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Remove one from bag"
          disabled={!cart.items.some((entry) => entry.listingId === item.id)}
          onPress={() => {
            setError(cart.change(item.id, -1) ?? '');
            setFeedback('Bag updated.');
          }}
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: c.soft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="minus" color={c.primary} />
        </Pressable>
        <Copy bold>{cart.items.find((entry) => entry.listingId === item.id)?.quantity ?? 0}</Copy>
        <View style={{ flex: 1 }}>
          <Button
            title="Add to bag"
            icon="plus"
            disabled={!available}
            onPress={() => {
              const problem = cart.change(item.id, 1);
              setError(problem ?? '');
              setFeedback(problem ? '' : 'Added to your bag.');
            }}
          />
        </View>
      </View>
      <Button
        title={`View bag (${cart.items.reduce((n, i) => n + i.quantity, 0)})`}
        kind="outline"
        onPress={() => nav.navigate('Cart')}
      />
      <FoodInformation id={item.id} editable={item.sellerId === me.id} />
      {seller.id !== me.id && (
        <Button
          title={
            state.favorites?.some((f) => f.userId === me.id && f.listingId === item.id)
              ? 'Remove from saved food'
              : 'Save food'
          }
          kind="outline"
          icon="heart"
          onPress={async () => {
            const result = await run({
              type: 'favorite',
              listingId: item.id,
              saved: !state.favorites?.some((f) => f.userId === me.id && f.listingId === item.id),
            });
            if (!result.ok) setError(result.error);
            else {
              setError('');
              setFeedback('Saved food updated.');
            }
          }}
        />
      )}
      <View style={{ backgroundColor: c.surface, borderRadius: 16, padding: 18, gap: 12 }}>
        <View style={common.between}>
          <View>
            <Copy size={20} bold>
              {seller.name}
            </Copy>
            <Copy muted>
              Room {seller.room} · {seller.open && !seller.suspended ? 'Open now' : 'Closed'}
            </Copy>
          </View>
          <Icon name="shopping-bag" color={c.primary} />
        </View>
        <Copy>Pay at pickup · {seller.payment}</Copy>
        <Button
          title="View seller profile"
          kind="outline"
          onPress={() => nav.navigate('Seller', { sellerId: seller.id })}
        />
        <Copy size={14} muted>
          {reviews.length
            ? `${(reviews.reduce((n, r) => n + r.stars, 0) / reviews.length).toFixed(1)} / 5 from ${reviews.length} verified purchases`
            : 'No ratings yet'}
        </Copy>
        <Button
          title={following ? 'Following seller' : 'Follow seller'}
          kind="outline"
          icon={following ? 'check' : 'bell'}
          onPress={async () => {
            const result = await run({ type: 'follow', sellerId: seller.id });
            if (!result.ok) setError(result.error);
            else
              setFeedback(
                following
                  ? 'Seller unfollowed.'
                  : mode === 'demo'
                    ? 'Seller followed in this demo. Push delivery will be connected with the backend.'
                    : 'Seller followed. You can manage new-food alerts in account settings.',
              );
          }}
        />
        {seller.sharePhone && seller.phone ? (
          <View style={common.wrap}>
            <Button
              title="Call seller"
              kind="soft"
              onPress={() => contact(`tel:${seller.phone}`)}
            />
            <Button
              title="WhatsApp"
              kind="soft"
              onPress={() => contact(`https://wa.me/${seller.phone.replace(/\D/g, '')}`)}
            />
            <Copy size={12} muted>
              Seller-provided number · not verified
            </Copy>
          </View>
        ) : null}
      </View>
      <Notice text="Request first. Once accepted, collect within 30 minutes and pay the seller directly. Check the package and date before paying." />
      {error ? <Notice error text={error} /> : null}
      {feedback ? <Notice text={feedback} /> : null}
      {reviews.slice(0, 3).map((r) => (
        <ReviewCard key={r.orderId} review={r} />
      ))}
      {reviews.length > 3 && (
        <Button
          title="Read all seller reviews"
          kind="outline"
          onPress={() => nav.navigate('Seller', { sellerId: seller.id })}
        />
      )}
      <Button title="Report this listing" kind="danger" onPress={() => setReporting(!reporting)} />
      {reporting && (
        <ReportForm
          listingId={item.id}
          onDone={() => {
            setReporting(false);
            setFeedback('Report submitted. Track its status in My reports.');
          }}
        />
      )}
    </Page>
  );
}

export function CartScreen() {
  const c = usePalette();
  const cart = useCart();
  const { state, run } = useStore();
  const me = useMe();
  const nav = useNavigation<Nav>();
  const [error, setError] = useState('');
  if (!state.hostels.some((h) => h.id === me.hostelId && h.active))
    return (
      <Page>
        <Empty title="Marketplace paused" text="New orders are paused in your hostel." />
      </Page>
    );
  const products = cart.items.map((i) => ({
    ...i,
    listing: state.listings.find((l) => l.id === i.listingId)!,
  }));
  if (products.some((p) => !p.listing))
    return (
      <Page>
        <Empty
          title="Your bag needs a refresh"
          text="Some items are no longer loaded or available. Empty the bag and select the available food again."
        />
        <Button title="Empty bag" onPress={cart.clear} />
      </Page>
    );
  if (!products.length)
    return (
      <Page>
        <Empty
          title="Your bag is waiting"
          text="Pick a snack from an open seller in your hostel to get started."
        />
        <Button title="Explore food" onPress={() => nav.popToTop()} />
      </Page>
    );
  const seller = person(state, products[0].listing.sellerId);
  return (
    <Page>
      <Heading title="Your snack run" subtitle={`${seller.name} · Room ${seller.room}`} />
      {cart.notices.map((text) => (
        <Notice key={text} text={text} />
      ))}
      {products.map(({ listing, quantity }) => (
        <View
          key={listing.id}
          style={{ gap: 12, backgroundColor: c.surface, borderRadius: 16, padding: 12 }}
        >
          <View style={[common.row, { alignItems: 'flex-start' }]}>
            <View style={{ width: 80 }}>
              <FoodPhoto item={listing} height={72} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Copy bold>{listing.name}</Copy>
              <Copy bold>{money(listing.price * quantity)}</Copy>
            </View>
          </View>
          <View style={common.row}>
            <Button
              title="−"
              kind="outline"
              onPress={() => setError(cart.change(listing.id, -1) ?? '')}
            />
            <Copy accessibilityLabel={`Quantity ${quantity}`}>{quantity}</Copy>
            <Button
              title="+"
              kind="outline"
              onPress={() => setError(cart.change(listing.id, 1) ?? '')}
            />
            <Copy size={13} muted style={{ flexShrink: 1 }}>
              {money(listing.price)} each
            </Copy>
          </View>
        </View>
      ))}
      <View style={common.between}>
        <Copy size={22} bold>
          Total
        </Copy>
        <Copy size={26} bold>
          {money(products.reduce((n, p) => n + p.listing.price * p.quantity, 0))}
        </Copy>
      </View>
      <Notice
        text={`Pay directly at pickup: ${seller.payment}. No platform fee. The seller has 15 minutes to accept; stock is reserved only after acceptance.`}
      />
      {error ? <Notice text={error} error /> : null}
      <Button
        title="Request order"
        onPress={async () => {
          const id = uid();
          const result = await run({ type: 'request', id, items: cart.items });
          if (!result.ok) setError(result.error);
          else {
            cart.clear();
            nav.replace('Order', { orderId: id });
          }
        }}
      />
      <Button title="Empty bag" kind="danger" onPress={cart.clear} />
    </Page>
  );
}
