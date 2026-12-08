import React, { useEffect, useState } from 'react';
import { BackHandler, Switch, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import { activeOrder, payments, person, type Command, type Payment } from '../domain/marketplace';
import { useMe, useStore } from '../state/Store';
import { Button, Chip, Copy, Empty, Field, Heading, Notice, Page, common } from '../ui/components';
import { usePalette } from '../ui/theme';
import { backend } from '../services/backend';
import { HostelDirectory } from './HostelDirectory';
import { ModerationEntry } from './Moderation';

function ProfileForm({ onboarding = false }: { onboarding?: boolean }) {
  const { state, run, mode } = useStore();
  const me = useMe();
  const [name, setName] = useState(me.name === 'You' ? '' : me.name);
  const [room, setRoom] = useState(me.room);
  const [hostelId, setHostelId] = useState(me.hostelId);
  const [payment, setPayment] = useState<Payment>(me.payment);
  const [phone, setPhone] = useState(me.phone);
  const [sharePhone, setSharePhone] = useState(me.sharePhone);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!onboarding || step !== 1) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep(0);
      setError('');
      return true;
    });
    return () => subscription.remove();
  }, [onboarding, step]);
  return (
    <View style={{ gap: 16 }}>
      {onboarding && (
        <Copy size={14} bold>
          {step === 0 ? 'Step 1 of 2 · Your hostel' : 'Step 2 of 2 · Your pickup details'}
        </Copy>
      )}
      {(!onboarding || step === 1) && (
        <>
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
        </>
      )}
      {(!onboarding || step === 0) && (
        <>
          <Copy bold>Your hostel</Copy>
          <View style={common.wrap}>
            {state.hostels
              .filter((h) => h.active || (!onboarding && h.id === me.hostelId))
              .map((h) => (
                <Chip
                  key={h.id}
                  title={h.active ? h.name : `${h.name} (paused)`}
                  selected={h.id === hostelId}
                  onPress={async () => {
                    setHostelId(h.id);
                    setSaved(false);
                  }}
                />
              ))}
          </View>
          {onboarding && (
            <Copy muted size={14}>
              You’ll see food from this hostel. Membership is self-declared; choose where you
              currently live.
            </Copy>
          )}
        </>
      )}
      {onboarding && step === 0 ? (
        <Button
          title="Continue"
          disabled={!state.hostels.some((h) => h.active && h.id === hostelId)}
          onPress={() => setStep(1)}
        />
      ) : (
        <>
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
            title={
              onboarding
                ? mode === 'demo'
                  ? 'Enter the demo'
                  : 'Join your hostel'
                : 'Save profile'
            }
            onPress={async () => {
              const result = await run({
                type: 'profile',
                name,
                room,
                hostelId,
                payment,
                phone,
                sharePhone,
              });
              setError(result.ok ? '' : result.error);
              setSaved(result.ok);
            }}
          />
          {onboarding && (
            <Button
              title="Back to hostel selection"
              kind="outline"
              onPress={() => {
                setError('');
                setStep(0);
              }}
            />
          )}
        </>
      )}
    </View>
  );
}
export function WelcomeScreen() {
  const { state, mode, refresh, signOut } = useStore();
  const me = useMe();
  return (
    <Page>
      <View style={{ paddingTop: 16, gap: 12 }}>
        <Copy size={38} bold>
          HostelBite
        </Copy>
        <Heading
          title="Your hostel. Your snack stop."
          subtitle="Buy and sell packaged food with the people down the hall."
        />
      </View>
      {mode === 'demo' ? (
        <Notice text="Welcome to the local demo. No sign-in, real payments, or server connection yet. Everything stays on this device; sample hostels are not the official KIIT directory." />
      ) : (
        <Notice text="Choose the hostel you live in. Your room number will be visible when you sell. Hostel membership is self-declared." />
      )}
      {mode === 'live' && !state.hostels.some((h) => h.active) && (
        <>
          <Notice
            text={
              me.admin
                ? 'Add the first hostel to open your campus marketplace.'
                : 'Your team is preparing the hostel directory. Refresh in a moment.'
            }
          />
          {me.admin && <HostelDirectory />}
          <Button title="Refresh hostels" kind="outline" onPress={refresh} />
        </>
      )}
      <ProfileForm onboarding />
      <View style={{ gap: 8 }}>
        <Copy bold>How pickup works</Copy>
        <Copy size={14} muted>
          Request food from an open seller. They have 15 minutes to accept. Once accepted, collect
          within 30 minutes and pay the seller directly with cash or UPI.
        </Copy>
        <Copy size={14} muted>
          Sell only sealed, in-date packaged food. Your room is visible on listings so buyers can
          find you.
        </Copy>
      </View>
      {mode === 'demo' && (
        <Copy size={13} muted>
          Explore the order cycle using sample accounts from Profile. The live app uses Google
          sign-in.
        </Copy>
      )}
      {mode === 'live' && <Button title="Sign out" kind="outline" onPress={signOut} />}
    </Page>
  );
}
export function ProfileScreen() {
  const { state, switchDemoUser, reset, mode } = useStore();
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
      <Button title="Saved food & sellers" kind="outline" onPress={() => nav.navigate('Saved')} />
      <Button
        title="View my seller profile"
        kind="outline"
        onPress={() => nav.navigate('Seller', { sellerId: me.id })}
      />
      <Button
        title={mode === 'demo' && me.admin ? 'Open moderation queue' : 'My reports'}
        kind="outline"
        onPress={() => nav.navigate('Reports')}
      />
      <ModerationEntry />
      {mode === 'live' && (
        <Button
          title="Verify hostel membership"
          kind="outline"
          onPress={() => nav.navigate('Membership')}
        />
      )}
      {mode === 'live' && (
        <Button title="Order support" kind="outline" onPress={() => nav.navigate('Support')} />
      )}
      <Notice text="Changing hostel requires no active orders and unpublishes your old listings. Room changes apply to future orders only." />
      <View style={{ gap: 8 }}>
        <Copy size={22} bold>
          Following
        </Copy>
        {followed.length ? (
          followed.map((p) => (
            <Button
              key={p.id}
              title={`${p.name} · Room ${p.room}`}
              kind="outline"
              onPress={() => nav.navigate('Seller', { sellerId: p.id })}
            />
          ))
        ) : (
          <Copy muted>Follow a seller from a product page to keep them close.</Copy>
        )}
        <Copy size={13} muted>
          {mode === 'demo'
            ? 'Push notifications are not sent in the demo.'
            : 'Manage new-food alerts and device notifications in account settings.'}
        </Copy>
      </View>
      {me.admin && (
        <Button title="Open team admin" icon="shield" onPress={() => nav.navigate('Admin')} />
      )}
      <Button
        title="Notifications & privacy"
        kind="outline"
        onPress={() => nav.navigate('Account')}
      />
      <Button
        title="Open notification inbox"
        kind="outline"
        onPress={() => nav.navigate('Inbox')}
      />
      {mode === 'demo' && (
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
      )}
    </Page>
  );
}
export function AdminScreen() {
  const { state, run, mode } = useStore();
  const me = useMe();
  const c = usePalette();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [health, setHealth] = useState<Record<string, number | null> | null>(null);
  const [healthError, setHealthError] = useState('');
  const [monitor, setMonitor] = useState<{
    activeAlerts: { code: string; count: number }[];
    recentClientErrors: number;
  } | null>(null);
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
  async function perform(command: Command) {
    const result = await run(command);
    setError(result.ok ? '' : result.error);
    if (result.ok)
      setFeedback(mode === 'demo' ? 'Change saved in the local demo.' : 'Change saved.');
    return result.ok;
  }
  const reports = mode === 'demo' ? state.reports.filter((r) => !r.resolved) : [];
  const needsAttention = state.orders.filter(
    (o) => o.status === 'accepted' && person(state, o.sellerId).suspended,
  );
  return (
    <Page>
      <Heading title="Team admin" subtitle="Hostels, selling access, and student reports." />
      <Button
        title="Marketplace analytics"
        icon="bar-chart-2"
        kind="outline"
        onPress={() => nav.navigate('AdminAnalytics')}
      />
      {mode === 'live' && (
        <Button
          title="Manage announcements"
          kind="outline"
          onPress={() => nav.navigate('AdminAnnouncements')}
        />
      )}
      {mode === 'demo' ? (
        <Button
          title="Open moderation queue"
          icon="shield"
          onPress={() => nav.navigate('Reports')}
        />
      ) : (
        <ModerationEntry />
      )}
      {mode === 'live' && (
        <View style={{ gap: 12 }}>
          <Copy size={22} bold>
            Service health
          </Copy>
          <Button
            title="Check order and push health"
            kind="outline"
            onPress={async () => {
              setHealthError('');
              const [healthResult, monitorResult] = await Promise.all([
                backend!.rpc('hb_health_v1'),
                backend!.rpc('hb_monitor_v1'),
              ]);
              const { data, error } = healthResult;
              if (error) {
                setHealth(null);
                setHealthError(
                  'Health check unavailable. Check the connection and whether the monitoring migration is deployed.',
                );
              } else setHealth(data);
              setMonitor(monitorResult.error ? null : monitorResult.data);
            }}
          />
          {healthError ? <Notice error text={healthError} /> : null}
          {monitor && (
            <>
              <Copy>App errors reported in 24 hours: {monitor.recentClientErrors}</Copy>
              {monitor.activeAlerts.length ? (
                monitor.activeAlerts.map((alert) => (
                  <Notice
                    key={alert.code}
                    error
                    text={`${alert.code.replaceAll('_', ' ')}: ${alert.count} affected`}
                  />
                ))
              ) : (
                <Copy muted>No active service alerts.</Copy>
              )}
            </>
          )}
          {health && (
            <>
              <Copy muted>Checked {new Date(health.checkedAt!).toLocaleString('en-IN')}</Copy>
              <Copy>Overdue orders: {health.overdueOrders}</Copy>
              <Copy>
                Push waiting: {health.pushWaiting} · exhausted retries: {health.pushExhausted}
              </Copy>
              <Copy>
                Push receipt errors: {health.pushReceiptErrors} · expired leases:{' '}
                {health.expiredPushLeases}
              </Copy>
              <Copy size={13} muted>
                Automatic checks run every five minutes and alert team admins when service problems
                appear. Waiting jobs may be normal; exhausted retries or overdue orders need
                investigation.
              </Copy>
            </>
          )}
        </View>
      )}
      {mode === 'demo' && (
        <Notice text="Local demo administration only. Production roles must be assigned and enforced on the server." />
      )}
      {mode === 'live' && (
        <>
          <Field
            label="Add team admin by Google email"
            value={adminEmail}
            onChangeText={setAdminEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <Notice text="This grants equal admin access when that Google account signs in. Only invite trusted team members." />
          <Button
            title="Grant admin invitation"
            kind="outline"
            onPress={async () => {
              if (await perform({ type: 'adminInvite', email: adminEmail })) setAdminEmail('');
            }}
          />
        </>
      )}
      {error ? <Notice error text={error} /> : null}
      {feedback ? <Notice text={feedback} /> : null}
      <HostelDirectory />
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
      {mode === 'demo' && (
        <>
          <Copy size={22} bold>
            Open reports ({reports.length})
          </Copy>
          {!reports.length && <Copy muted>No reports waiting for review.</Copy>}
        </>
      )}
      {reports.map((r) => (
        <View
          key={r.id}
          style={{ backgroundColor: c.surface, borderRadius: 16, padding: 16, gap: 8 }}
        >
          <Copy bold>
            {r.reviewOrderId
              ? 'Reported review'
              : (state.listings.find((l) => l.id === r.listingId)?.name ?? 'Unavailable listing')}
          </Copy>
          <Copy>{r.reason}</Copy>
          <Copy size={12} muted>
            Reported by {person(state, r.reporterId).name}
          </Copy>
          <Button
            title="Review in moderation queue"
            kind="outline"
            onPress={() => nav.navigate('Reports')}
          />
        </View>
      ))}
      <Copy size={13} muted>
        {state.orders.filter(activeOrder).length} active orders ·{' '}
        {state.orders.filter((o) => o.status === 'completed').length} completed pickups
      </Copy>
    </Page>
  );
}
