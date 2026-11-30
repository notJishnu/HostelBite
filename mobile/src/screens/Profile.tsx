import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import { activeOrder, payments, person, type Command, type Payment } from '../domain/marketplace';
import { uid, useMe, useStore } from '../state/Store';
import { Button, Chip, Copy, Empty, Field, Heading, Notice, Page, common } from '../ui/components';
import { usePalette } from '../ui/theme';

function ProfileForm({ onboarding = false }: { onboarding?: boolean }) {
  const { state, run } = useStore();
  const me = useMe();
  const [name, setName] = useState(me.name === 'You' ? '' : me.name);
  const [room, setRoom] = useState(me.room);
  const [hostelId, setHostelId] = useState(me.hostelId);
  const [payment, setPayment] = useState<Payment>(me.payment);
  const [phone, setPhone] = useState(me.phone);
  const [sharePhone, setSharePhone] = useState(me.sharePhone);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  return (
    <View style={{ gap: 16 }}>
      <Field
        label="Your name"
        value={name}
        onChangeText={(value) => {
          setName(value);
          setSaved(false);
        }}
        placeholder="What should we call you?"
        maxLength={60}
      />
      <Copy bold>Your hostel</Copy>
      <View style={common.wrap}>
        {state.hostels
          .filter((h) => h.active)
          .map((h) => (
            <Chip
              key={h.id}
              title={h.name}
              selected={h.id === hostelId}
              onPress={() => {
                setHostelId(h.id);
                setSaved(false);
              }}
            />
          ))}
      </View>
      <Field
        label="Room number · visible on your listings"
        value={room}
        onChangeText={setRoom}
        maxLength={30}
      />
      {!onboarding && (
        <>
          <Copy bold>Payments you accept as a seller</Copy>
          <View style={common.wrap}>
            {payments.map((p) => (
              <Chip key={p} title={p} selected={payment === p} onPress={() => setPayment(p)} />
            ))}
          </View>
          <View style={common.between}>
            <Copy style={{ flex: 1 }}>Show my phone / WhatsApp on my listings</Copy>
            <Switch
              accessibilityLabel="Share contact number on listings"
              value={sharePhone}
              onValueChange={setSharePhone}
            />
          </View>
          {sharePhone && (
            <Field
              label="Phone with country code (e.g. +91…)"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={16}
            />
          )}
        </>
      )}
      {error ? <Notice error text={error} /> : null}
      {saved && <Notice text="Profile saved." />}
      <Button
        title={onboarding ? 'Enter the demo' : 'Save profile'}
        onPress={() => {
          const result = run({ type: 'profile', name, room, hostelId, payment, phone, sharePhone });
          setError(result.ok ? '' : result.error);
          setSaved(result.ok);
        }}
      />
    </View>
  );
}
export function WelcomeScreen() {
  return (
    <Page>
      <View style={{ paddingTop: 40, gap: 12 }}>
        <Copy size={38} bold>
          HostelBite
        </Copy>
        <Heading
          title="Your hostel. Your snack stop."
          subtitle="Buy and sell packaged food with the people down the hall."
        />
      </View>
      <Notice text="Welcome to the local demo. No sign-in, real payments, or server connection yet. Everything stays on this device; sample hostels are not the official KIIT directory." />
      <ProfileForm onboarding />
      <Copy size={13} muted>
        Google sign-in will be added with the live backend. You can explore the full order cycle
        using demo accounts from Profile.
      </Copy>
    </Page>
  );
}
export function ProfileScreen() {
  const { state, switchDemoUser, reset } = useStore();
  const me = useMe();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const [confirmReset, setConfirmReset] = useState(false);
  const followed = state.people.filter((p) => state.follows.includes(`${me.id}:${p.id}`));
  return (
    <Page>
      <Heading
        title="Make yourself at home"
        subtitle="Your hostel details and selling preferences."
      />
      <ProfileForm key={me.id} />
      <Notice text="Changing hostel requires no active orders and unpublishes your old listings. Room changes apply to future orders only." />
      <View style={{ gap: 8 }}>
        <Copy size={22} bold>
          Following
        </Copy>
        {followed.length ? (
          followed.map((p) => (
            <Copy key={p.id}>
              {p.name} · Room {p.room}
            </Copy>
          ))
        ) : (
          <Copy muted>Follow a seller from a product page to keep them close.</Copy>
        )}
        <Copy size={13} muted>
          New-listing push notifications will be connected with the live backend.
        </Copy>
      </View>
      {me.admin && (
        <Button title="Open team admin" icon="shield" onPress={() => nav.navigate('Admin')} />
      )}
      <View style={{ gap: 12 }}>
        <Copy size={22} bold>
          Demo playground
        </Copy>
        <Copy muted>
          Switch accounts to try both sides of a purchase. This is a testing tool, not sign-in or
          production access control.
        </Copy>
        <View style={common.wrap}>
          {state.people.map((p) => (
            <Chip
              key={p.id}
              title={`${p.name}${p.admin ? ' (admin)' : ''}`}
              selected={p.id === me.id}
              onPress={() => switchDemoUser(p.id)}
            />
          ))}
        </View>
        <Button title="Reset local demo" kind="danger" onPress={() => setConfirmReset(true)} />
        {confirmReset && (
          <>
            <Notice
              error
              text="This will delete all demo orders, listings, reviews, messages, and profile changes on this device."
            />
            <Button title="Delete demo data and restart" kind="outline" onPress={reset} />
            <Button title="Keep my demo" kind="soft" onPress={() => setConfirmReset(false)} />
          </>
        )}
      </View>
    </Page>
  );
}
export function AdminScreen() {
  const { state, run } = useStore();
  const me = useMe();
  const c = usePalette();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const [hostel, setHostel] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  if (!me.admin)
    return (
      <Page>
        <Empty
          icon="lock"
          title="Admin access required"
          text="This account does not have team administration access."
        />
      </Page>
    );
  function perform(command: Command) {
    const result = run(command);
    setError(result.ok ? '' : result.error);
    if (result.ok) setFeedback('Change saved in the local demo.');
    return result.ok;
  }
  const reports = state.reports.filter((r) => !r.resolved);
  const needsAttention = state.orders.filter(
    (o) => o.status === 'accepted' && person(state, o.sellerId).suspended,
  );
  return (
    <Page>
      <Heading title="Team admin" subtitle="Hostels, selling access, and student reports." />
      <Notice text="Local demo administration only. Production roles must be assigned and enforced on the server." />
      {error ? <Notice error text={error} /> : null}
      {feedback ? <Notice text={feedback} /> : null}
      <Copy size={22} bold>
        Hostel directory
      </Copy>
      {state.hostels.map((h) => (
        <Copy key={h.id}>{h.name}</Copy>
      ))}
      <Field
        label="Add a hostel"
        value={hostel}
        onChangeText={setHostel}
        placeholder="Use the hostel’s official name"
        maxLength={60}
      />
      <Button
        title="Add hostel"
        kind="outline"
        onPress={() => {
          if (perform({ type: 'hostel', id: uid(), name: hostel })) setHostel('');
        }}
      />
      <Copy size={22} bold>
        Selling access
      </Copy>
      {state.people
        .filter((p) => !p.admin)
        .map((p) => (
          <View
            key={p.id}
            style={{ gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}
          >
            <View style={common.between}>
              <View style={{ flex: 1 }}>
                <Copy bold>{p.name}</Copy>
                <Copy size={13} muted>
                  {p.suspended ? 'Selling suspended · buying allowed' : 'Selling allowed'}
                </Copy>
              </View>
              <Button
                title={p.suspended ? 'Restore' : 'Suspend'}
                kind={p.suspended ? 'outline' : 'danger'}
                onPress={() =>
                  perform({ type: 'suspend', sellerId: p.id, suspended: !p.suspended })
                }
              />
            </View>
          </View>
        ))}
      {needsAttention.length > 0 && (
        <>
          <Copy size={22} bold>
            Accepted orders needing review
          </Copy>
          <Copy muted>
            Suspension preserves accepted orders. Review them before deciding whether to cancel.
          </Copy>
          {needsAttention.map((o) => (
            <Button
              key={o.id}
              title={`Review order ${o.id.slice(-6)}`}
              kind="outline"
              onPress={() => nav.navigate('Order', { orderId: o.id })}
            />
          ))}
        </>
      )}
      <Copy size={22} bold>
        Open reports ({reports.length})
      </Copy>
      {!reports.length && <Copy muted>No reports waiting for review.</Copy>}
      {reports.map((r) => (
        <View
          key={r.id}
          style={{ backgroundColor: c.surface, borderRadius: 16, padding: 16, gap: 8 }}
        >
          <Copy bold>
            {state.listings.find((l) => l.id === r.listingId)?.name ?? 'Unavailable listing'}
          </Copy>
          <Copy>{r.reason}</Copy>
          <Copy size={12} muted>
            Reported by {person(state, r.reporterId).name}
          </Copy>
          <Button
            title="Mark reviewed"
            kind="outline"
            onPress={() => perform({ type: 'resolve', reportId: r.id })}
          />
        </View>
      ))}
      <Copy size={13} muted>
        {state.orders.filter(activeOrder).length} active demo orders ·{' '}
        {state.orders.filter((o) => o.status === 'completed').length} completed pickups
      </Copy>
    </Page>
  );
}
