import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useIsFocused, useNavigation, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import {
  activeOrder,
  money,
  person,
  total,
  type Command,
  type Status,
} from '../domain/marketplace';
import { uid, useMe, useStore } from '../state/Store';
import {
  Button,
  Chip,
  Copy,
  Empty,
  Field,
  Heading,
  Icon,
  Notice,
  Page,
  common,
} from '../ui/components';
import { usePalette } from '../ui/theme';
import { useServerPage } from '../state/useServerPage';
import { useCart } from '../state/Cart';
import { repeatOrder } from '../domain/retention';
import { ReviewCard } from '../ui/Trust';
import { useAppVisible } from '../state/useAppVisible';
const labels: Record<Status, string> = {
  pending: 'Waiting for seller',
  accepted: 'Ready for pickup',
  completed: 'Picked up',
  cancelled: 'Cancelled',
  expired: 'Request expired',
};

export function OrdersScreen() {
  const { state } = useStore();
  const me = useMe();
  const c = usePalette();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const [mode, setMode] = useState<'buying' | 'selling'>('buying');
  const [activeOnly, setActiveOnly] = useState(true);
  const [limit, setLimit] = useState(20);
  const page = useServerPage('orders', { order_role: mode });
  useEffect(() => setLimit(20), [mode, activeOnly]);
  const orders = state.orders
    .filter(
      (o) =>
        (mode === 'buying' ? o.buyerId === me.id : o.sellerId === me.id) &&
        (!activeOnly || activeOrder(o)),
    )
    .sort(
      (a, b) =>
        Number(activeOrder(b)) - Number(activeOrder(a)) ||
        (activeOrder(a) ? a.deadline - b.deadline : b.createdAt - a.createdAt),
    );
  return (
    <Page>
      <Heading title="Your orders" subtitle="From request to your next snack break." />
      <View style={common.wrap}>
        <Chip title="Buying" selected={mode === 'buying'} onPress={() => setMode('buying')} />
        <Chip title="Selling" selected={mode === 'selling'} onPress={() => setMode('selling')} />
      </View>
      {page.loading && !activeOnly && (
        <Copy accessibilityLiveRegion="polite">Loading order history…</Copy>
      )}
      {Boolean(page.error) && (
        <>
          <Notice error text={page.error} />
          <Button title="Retry order history" kind="outline" onPress={page.retry} />
        </>
      )}
      <View style={common.wrap}>
        <Chip title="Active" selected={activeOnly} onPress={() => setActiveOnly(true)} />
        <Chip title="All orders" selected={!activeOnly} onPress={() => setActiveOnly(false)} />
      </View>
      {orders.length === 0 ? (
        <Empty
          icon="clipboard"
          title={activeOnly ? 'No active orders' : 'No orders yet'}
          text={
            mode === 'buying'
              ? 'Your food requests will appear here. Start by exploring your hostel’s available food.'
              : 'When someone requests your food, you can accept it here.'
          }
        />
      ) : (
        orders.slice(0, limit).map((order) => (
          <Pressable
            key={order.id}
            accessibilityRole="button"
            onPress={() => nav.navigate('Order', { orderId: order.id })}
            style={({ pressed }) => ({
              backgroundColor: c.surface,
              padding: 18,
              gap: 10,
              borderRadius: 16,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View style={common.between}>
              <Copy bold style={{ color: order.status === 'accepted' ? c.green : c.primary }}>
                {labels[order.status]}
              </Copy>
              <Icon name="chevron-right" />
            </View>
            <Copy size={18} bold>
              {order.lines.map((l) => `${l.quantity} × ${l.name}`).join(', ')}
            </Copy>
            <Copy muted>
              {mode === 'buying'
                ? person(state, order.sellerId).name
                : person(state, order.buyerId).name}{' '}
              · Room {order.room}
            </Copy>
            {state.messages.some(
              (m) => m.orderId === order.id && m.senderId !== me.id && !m.read,
            ) && (
              <Copy size={13} bold style={{ color: c.primary }}>
                Unread messages
              </Copy>
            )}
            <View style={common.between}>
              <Copy bold>{money(total(order))}</Copy>
              <Copy size={12} muted>
                {new Date(order.createdAt).toLocaleString('en-IN', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Copy>
            </View>
          </Pressable>
        ))
      )}
      {orders.length > limit && (
        <Button title="Show more orders" kind="outline" onPress={() => setLimit(limit + 20)} />
      )}
      {!activeOnly && page.hasMore && (
        <Button
          title="Load older orders"
          kind="outline"
          disabled={page.loading}
          onPress={async () => {
            await page.more();
            setLimit((n) => n + 20);
          }}
        />
      )}
    </Page>
  );
}

export function OrderScreen({ route }: { route: RouteProp<RootRoutes, 'Order'> }) {
  const { state, run, mode, serverOffset, loadDetail } = useStore();
  const me = useMe();
  const cart = useCart();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const focused = useIsFocused();
  const appVisible = useAppVisible();
  const [repeatReady, setRepeatReady] = useState(false);
  const c = usePalette();
  const [error, setError] = useState('');
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmPickup, setConfirmPickup] = useState(false);
  const [message, setMessage] = useState('');
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState('');
  const [now, setNow] = useState(Date.now());
  const missing = !state.orders.some((o) => o.id === route.params.orderId);
  const [detailLoading, setDetailLoading] = useState(false);
  const runRef = useRef(run);
  runRef.current = run;
  const unread = state.messages
    .filter((m) => m.orderId === route.params.orderId && m.senderId !== me.id && !m.read)
    .at(-1)?.id;
  useEffect(() => {
    if (focused && appVisible && unread)
      void runRef.current({ type: 'readChat', orderId: route.params.orderId, messageId: unread });
  }, [focused, appVisible, unread, route.params.orderId, state.serverNow]);
  useEffect(() => {
    if (!loadDetail) return;
    let cancelled = false;
    setDetailLoading(true);
    void loadDetail('orders', route.params.orderId)
      .catch(() => {
        if (!cancelled) setError('Could not load this order. Check your connection and reopen it.');
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [missing, loadDetail, route.params.orderId, state.serverNow]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const order = state.orders.find(
    (o) =>
      o.id === route.params.orderId && (o.buyerId === me.id || o.sellerId === me.id || me.admin),
  );
  if (!order)
    return (
      <Page>
        <Empty
          title={detailLoading ? 'Loading order…' : 'Order unavailable'}
          text={error || 'This order is not available for your account.'}
        />
      </Page>
    );
  const seller = person(state, order.sellerId);
  const isSeller = me.id === order.sellerId;
  const participant = isSeller || me.id === order.buyerId;
  const clock = Math.max(now + serverOffset, order.acceptedAt ?? order.createdAt);
  const seconds = Math.max(0, Math.ceil((order.deadline - clock) / 1000));
  const perform = async (command: Command) => {
    const result = await run(command);
    setError(result.ok ? '' : result.error);
    return result.ok;
  };
  const messages = participant ? state.messages.filter((m) => m.orderId === order.id) : [];
  const submittedReview = state.reviews.find((r) => r.orderId === order.id);
  return (
    <Page>
      {mode === 'live' && participant && (
        <Button
          title="Get help with this order"
          kind="outline"
          onPress={() => nav.navigate('Support', { orderId: order.id })}
        />
      )}
      <Heading
        title={labels[order.status]}
        subtitle={`Order ${order.id.slice(-6).toUpperCase()} · ${isSeller ? person(state, order.buyerId).name : seller.name}`}
      />
      {activeOrder(order) && (
        <View style={{ backgroundColor: c.soft, padding: 18, borderRadius: 16, gap: 6 }}>
          <View style={common.row}>
            <Icon name="clock" color={c.primary} />
            <Copy size={26} bold>
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </Copy>
          </View>
          <Copy>
            {order.status === 'pending'
              ? 'Time left for the seller to accept.'
              : 'Time left to collect and pay. The deadline cannot be extended.'}
          </Copy>
        </View>
      )}
      <View style={{ gap: 12 }}>
        {order.lines.map((line) => (
          <View key={line.listingId} style={common.between}>
            <Copy style={{ flex: 1 }}>
              {line.quantity} × {line.name}
            </Copy>
            <Copy bold>{money(line.price * line.quantity)}</Copy>
          </View>
        ))}
        <View style={common.between}>
          <Copy bold>Total at pickup</Copy>
          <Copy bold size={24}>
            {money(total(order))}
          </Copy>
        </View>
      </View>
      <Notice
        text={`Collect from Room ${order.room}. Pay using ${order.payment}. ${order.status === 'pending' ? 'Wait for acceptance before going to collect.' : 'The room and price above are the details agreed when you ordered.'}`}
      />
      {Boolean(order.reason) && <Notice text={order.reason!} />}
      {order.status === 'completed' && me.id === order.buyerId && (
        <View style={{ gap: 12 }}>
          <Button
            title="Order again"
            kind="outline"
            icon="repeat"
            onPress={async () => {
              setRepeatReady(false);
              setError('');
              try {
                if (loadDetail)
                  for (const line of order.lines) await loadDetail('listings', line.listingId);
                setRepeatReady(true);
              } catch {
                setError('Could not check current food availability. Reconnect and try again.');
              }
            }}
          />
          {repeatReady && (
            <>
              <Copy>
                Review current prices and available quantities in your bag before requesting.
                Unavailable items will be left out.
              </Copy>
              <Button
                title="Add available items to bag"
                onPress={() => {
                  try {
                    const next = repeatOrder(state, order);
                    const problem = cart.prepareRepeat(next.items, next.notices);
                    if (problem) setError(problem);
                    else nav.navigate('Cart');
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Could not prepare this order.');
                  }
                }}
              />
            </>
          )}
        </View>
      )}
      {error ? <Notice error text={error} /> : null}
      {isSeller && order.status === 'pending' && (
        <Button
          title="Accept full order"
          onPress={() => perform({ type: 'accept', orderId: order.id })}
        />
      )}
      {isSeller && order.status === 'accepted' && !confirmPickup && (
        <Button title="Record pickup & payment" onPress={() => setConfirmPickup(true)} />
      )}
      {confirmPickup && order.status === 'accepted' && (
        <View style={{ gap: 10 }}>
          <Notice text="Confirm only after handing over all items and receiving the full payment directly." />
          <Button
            title="Payment received · complete order"
            onPress={async () => {
              if (await perform({ type: 'complete', orderId: order.id })) setConfirmPickup(false);
            }}
          />
          <Button title="Not yet" kind="outline" onPress={() => setConfirmPickup(false)} />
        </View>
      )}
      {activeOrder(order) && (
        <Button
          title={isSeller && order.status === 'pending' ? 'Decline request' : 'Cancel order'}
          kind="danger"
          onPress={() => setCancel(!cancel)}
        />
      )}
      {cancel && activeOrder(order) && (
        <View style={{ gap: 12 }}>
          <Field
            label="Reason for cancellation"
            value={reason}
            onChangeText={setReason}
            maxLength={300}
          />
          <Button
            title="Confirm cancellation"
            kind="outline"
            onPress={async () => {
              if (await perform({ type: 'cancel', orderId: order.id, reason })) setCancel(false);
            }}
          />
        </View>
      )}
      {order.status === 'completed' &&
        me.id === order.buyerId &&
        !submittedReview &&
        !state.reviewedOrderIds?.includes(order.id) && (
          <View style={{ gap: 12 }}>
            <Copy size={22} bold>
              How was your pickup?
            </Copy>
            <View style={common.wrap}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable
                  key={n}
                  accessibilityRole="button"
                  accessibilityLabel={`${n} stars`}
                  accessibilityState={{ selected: stars === n }}
                  onPress={() => setStars(n)}
                  style={{
                    minWidth: 48,
                    minHeight: 48,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 12,
                    backgroundColor: n <= stars ? c.soft : c.surface,
                  }}
                >
                  <Icon name="star" color={n <= stars ? c.primary : c.muted} />
                </Pressable>
              ))}
            </View>
            <Field
              label="Written review (optional)"
              value={review}
              onChangeText={setReview}
              maxLength={500}
              multiline
            />
            <Button
              title="Submit review"
              disabled={stars === 0}
              onPress={() => perform({ type: 'review', orderId: order.id, stars, text: review })}
            />
          </View>
        )}
      {submittedReview && <ReviewCard review={submittedReview} />}
      {!submittedReview &&
        me.id === order.buyerId &&
        state.reviewedOrderIds?.includes(order.id) && (
          <Notice text="A review has already been submitted for this order. It is not currently visible." />
        )}
      {participant && (
        <View style={{ gap: 12 }}>
          <Copy size={22} bold>
            Order conversation
          </Copy>
          <Copy size={13} muted>
            {mode === 'demo'
              ? 'Demo messages stay on this device. Switch demo accounts to reply as the other student.'
              : 'Only you and the other participant can read this conversation.'}
          </Copy>
          {messages.length === 0 && (
            <Copy muted>No messages yet. Share pickup instructions here.</Copy>
          )}
          {messages.map((m) => (
            <View
              key={m.id}
              style={{
                alignSelf: m.senderId === me.id ? 'flex-end' : 'flex-start',
                maxWidth: '90%',
                backgroundColor: m.senderId === me.id ? c.soft : c.surface,
                padding: 14,
                borderRadius: 12,
              }}
            >
              <Copy size={12} muted>
                {person(state, m.senderId).name}
              </Copy>
              <Copy>{m.text}</Copy>
              <Copy size={11} muted>
                {new Date(m.createdAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {m.senderId === me.id ? (m.read ? ' · Read' : ' · Sent') : ''}
              </Copy>
            </View>
          ))}
          {activeOrder(order) && (
            <View style={common.wrap}>
              {(isSeller
                ? ['Your food is ready.', 'Please collect from the agreed room.']
                : ['I’m on my way.', 'I’m outside the room.']
              ).map((text) => (
                <Chip
                  key={text}
                  title={text}
                  selected={message === text}
                  onPress={() => setMessage(text)}
                />
              ))}
            </View>
          )}
          <Field
            label="Message"
            value={message}
            onChangeText={setMessage}
            maxLength={1000}
            multiline
            placeholder="I’m on my way…"
          />
          <Button
            title="Send message"
            kind="outline"
            disabled={!message.trim()}
            onPress={async () => {
              if (await perform({ type: 'message', id: uid(), orderId: order.id, text: message }))
                setMessage('');
            }}
          />
        </View>
      )}
    </Page>
  );
}
