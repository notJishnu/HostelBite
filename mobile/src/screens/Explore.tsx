import React, { useState } from 'react';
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
type Nav = NativeStackNavigationProp<RootRoutes>;

export function ExploreScreen() {
  const { state, mode, refresh } = useStore();
  const me = useMe();
  const c = usePalette();
  const nav = useNavigation<Nav>();
  const cart = useCart();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category | 'All'>('All');
  const { width } = useWindowDimensions();
  const listings = state.listings.filter((l) => {
    const seller = person(state, l.sellerId);
    return (
      l.hostelId === me.hostelId &&
      l.sellerId !== me.id &&
      l.published &&
      l.stock > 0 &&
      seller.open &&
      !seller.suspended &&
      (category === 'All' || l.category === category) &&
      `${l.name} ${seller.name}`.toLowerCase().includes(search.toLowerCase())
    );
  });
  return (
    <Page>
      <View style={common.between}>
        <View style={common.row}>
          <Icon name="map-pin" color={c.primary} />
          <View>
            <Copy bold>{state.hostels.find((h) => h.id === me.hostelId)?.name}</Copy>
            <Copy size={12} muted>
              KIIT campus · pickup only
            </Copy>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open bag, ${cart.items.reduce((n, i) => n + i.quantity, 0)} items`}
          onPress={() => nav.navigate('Cart')}
          style={{
            minWidth: 48,
            minHeight: 48,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c.soft,
            borderRadius: 14,
          }}
        >
          <Icon name="shopping-bag" color={c.primary} />
          {cart.items.length > 0 && (
            <Copy size={12} bold>
              {cart.items.reduce((n, i) => n + i.quantity, 0)}
            </Copy>
          )}
        </Pressable>
      </View>
      <View style={{ gap: 6 }}>
        <Copy size={32} bold>
          Good food.{'\n'}Just down the hall.
        </Copy>
        <Copy muted>Find your next snack from students nearby.</Copy>
      </View>
      <Field
        label="Find something tasty"
        placeholder="Search food or a seller"
        value={search}
        onChangeText={setSearch}
        returnKeyType="search"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {(['All', ...categories] as const).map((cat) => (
          <Chip
            key={cat}
            title={cat}
            selected={category === cat}
            onPress={() => setCategory(cat)}
          />
        ))}
      </ScrollView>
      <View style={common.between}>
        <Copy size={21} bold>
          Available in your hostel
        </Copy>
        <Copy size={13} muted>
          {listings.length} items
        </Copy>
      </View>
      {listings.length === 0 ? (
        <Empty
          icon="search"
          title="Nothing here just yet"
          text="Try another search or category. Only in-stock items from open sellers appear here."
        />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {listings.map((item) => {
            const seller = person(state, item.sellerId);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${money(item.price)}, ${item.stock} available, ${seller.name}, room ${seller.room}`}
                onPress={() => nav.navigate('Product', { listingId: item.id })}
                style={({ pressed }) => ({
                  width: width < 360 ? '100%' : '48%',
                  flexGrow: 1,
                  maxWidth: width < 360 ? '100%' : '49%',
                  backgroundColor: c.surface,
                  borderRadius: 16,
                  padding: 10,
                  gap: 8,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <FoodPhoto item={item} />
                <Copy size={12} muted>
                  {item.category}
                </Copy>
                <Copy bold>{item.name}</Copy>
                <Copy size={13} muted>
                  {seller.name} · Room {seller.room}
                </Copy>
                <View style={common.between}>
                  <Copy size={20} bold>
                    {money(item.price)}
                  </Copy>
                  <View style={{ backgroundColor: c.soft, borderRadius: 10, padding: 8 }}>
                    <Icon name="arrow-up-right" color={c.primary} size={20} />
                  </View>
                </View>
                <Copy size={12} style={{ color: c.green }}>
                  {item.stock} available
                </Copy>
              </Pressable>
            );
          })}
        </View>
      )}
      {mode === 'demo' ? (
        <Notice text="Local demo · Sample people, hostels, and products. No real orders or payments are sent." />
      ) : (
        <Button title="Refresh available food" kind="outline" onPress={refresh} />
      )}
    </Page>
  );
}

export function ProductScreen({ route }: { route: RouteProp<RootRoutes, 'Product'> }) {
  const { state, run, mode } = useStore();
  const me = useMe();
  const cart = useCart();
  const nav = useNavigation<Nav>();
  const c = usePalette();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const item = state.listings.find(
    (l) => l.id === route.params.listingId && l.hostelId === me.hostelId,
  );
  if (!item)
    return (
      <Page>
        <Empty
          title="Item unavailable"
          text="This listing is no longer available in your hostel."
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
      <FoodPhoto item={item} height={230} />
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
      <Button
        title="Add to bag"
        icon="plus"
        disabled={!available}
        onPress={async () => {
          const problem = cart.change(item.id, 1);
          setError(problem ?? '');
          setFeedback(problem ? '' : 'Added to your bag.');
        }}
      />
      <Button
        title={`View bag (${cart.items.reduce((n, i) => n + i.quantity, 0)})`}
        kind="outline"
        onPress={() => nav.navigate('Cart')}
      />
      {reviews.map((r) => (
        <View key={r.orderId} style={{ gap: 4 }}>
          <Copy bold>
            {person(state, r.buyerId).name} · {r.stars}/5
          </Copy>
          {r.text ? <Copy>{r.text}</Copy> : null}
        </View>
      ))}
      <Button title="Report this listing" kind="danger" onPress={() => setReporting(!reporting)} />
      {reporting && (
        <View style={{ gap: 12 }}>
          <Field
            label="What is wrong with this listing?"
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={500}
          />
          <Button
            title="Send report"
            kind="outline"
            onPress={async () => {
              const result = await run({ type: 'report', id: uid(), listingId: item.id, reason });
              if (!result.ok) setError(result.error);
              else {
                setReporting(false);
                setFeedback(
                  mode === 'demo'
                    ? 'Report saved. The demo admin can review it.'
                    : 'Report sent to your team admins.',
                );
              }
            }}
          />
        </View>
      )}
    </Page>
  );
}

export function CartScreen() {
  const cart = useCart();
  const { state, run } = useStore();
  const nav = useNavigation<Nav>();
  const [error, setError] = useState('');
  const products = cart.items.map((i) => ({
    ...i,
    listing: state.listings.find((l) => l.id === i.listingId)!,
  }));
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
      {products.map(({ listing, quantity }) => (
        <View key={listing.id} style={{ gap: 10 }}>
          <View style={common.between}>
            <Copy bold style={{ flex: 1 }}>
              {listing.name}
            </Copy>
            <Copy bold>{money(listing.price * quantity)}</Copy>
          </View>
          <View style={common.row}>
            <Button title="−" kind="outline" onPress={() => cart.change(listing.id, -1)} />
            <Copy accessibilityLabel={`Quantity ${quantity}`}>{quantity}</Copy>
            <Button
              title="+"
              kind="outline"
              onPress={() => setError(cart.change(listing.id, 1) ?? '')}
            />
            <Copy size={13} muted>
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
