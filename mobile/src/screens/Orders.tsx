import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useNavigation, type RouteProp } from '@react-navigation/native';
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
  const orders = state.orders.filter((o) =>
    mode === 'buying' ? o.buyerId === me.id : o.sellerId === me.id,
  );
  return (
    <Page>
      <Heading title="Your orders" subtitle="From request to your next snack break." />
      <View style={common.wrap}>
        <Chip title="Buying" selected={mode === 'buying'} onPress={() => setMode('buying')} />
        <Chip title="Selling" selected={mode === 'selling'} onPress={() => setMode('selling')} />
      </View>
      {orders.length === 0 ? (
        <Empty
          icon="clipboard"
          title="No orders yet"
          text={
            mode === 'buying'
              ? 'Your food requests will appear here. Start by exploring your hostel’s available food.'
              : 'When someone requests your food, you can accept it here.'
          }
        />
      ) : (
        orders.map((order) => (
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
    </Page>
  );
}

export function OrderScreen({ route }: { route: RouteProp<RootRoutes, 'Order'> }) {
  const { state, run, mode, serverOffset } = useStore();
  const me = useMe();
  const c = usePalette();
  const [error, setError] = useState('');
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmPickup, setConfirmPickup] = useState(false);
  const [message, setMessage] = useState('');
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState('');
  const [now, setNow] = useState(Date.now());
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
        <Empty title="Order unavailable" text="This order is not available for your account." />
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
      {order.reason && <Notice text={order.reason} />}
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
      {order.status === 'completed' && me.id === order.buyerId && !submittedReview && (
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
      {submittedReview && (
        <Notice
          text={`Buyer rating: ${submittedReview.stars}/5${submittedReview.text ? ` · ${submittedReview.text}` : ''}`}
        />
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
              </Copy>
            </View>
          ))}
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
