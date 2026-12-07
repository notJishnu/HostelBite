import React, { useEffect, useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import { Button, Copy, Field, Heading, Notice, Page, common } from '../ui/components';
import { useStore } from '../state/Store';
import { backend } from '../services/backend';
import { registerNotifications } from '../services/notifications';
import { PrivacyContent } from './Auth';
import { supportEmail } from '../config';
import { announcementPreference } from '../services/announcements';
export function AccountScreen() {
  const { state, run, signOut, mode } = useStore();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [announcements, setAnnouncements] = useState<boolean | null>(null);
  const [announcementError, setAnnouncementError] = useState('');
  const [announcementBusy, setAnnouncementBusy] = useState(false);
  const [announcementRetry, setAnnouncementRetry] = useState(0);
  useEffect(() => {
    if (mode !== 'live') return;
    let current = true;
    setAnnouncementError('');
    void announcementPreference().then(
      (value) => {
        if (current) setAnnouncements(value);
      },
      () => {
        if (current) setAnnouncementError('Could not load announcement alerts.');
      },
    );
    return () => {
      current = false;
    };
  }, [mode, state.currentUserId, announcementRetry]);
  const preferences = state.preferences ?? {
    orderAlerts: true,
    chatAlerts: true,
    listingAlerts: true,
  };
  async function toggle(key: keyof typeof preferences, value: boolean) {
    const result = await run({ type: 'preferences', ...preferences, [key]: value });
    setError(result.ok ? '' : result.error);
  }
  return (
    <Page>
      <Heading
        title="Your account"
        subtitle="Notification preferences, privacy, and account controls."
      />
      {error ? <Notice error text={error} /> : null}
      {status ? <Notice text={status} /> : null}
      <Copy size={22} bold>
        Push notifications
      </Copy>
      {(
        [
          ['orderAlerts', 'Order updates'],
          ['chatAlerts', 'Order messages'],
          ['listingAlerts', 'New food from followed sellers'],
        ] as const
      ).map(([key, label]) => (
        <View key={key} style={common.between}>
          <Copy style={{ flex: 1 }}>{label}</Copy>
          <Switch
            accessibilityLabel={label}
            value={preferences[key]}
            onValueChange={(v) => void toggle(key, v)}
          />
        </View>
      ))}
      {mode === 'live' && (
        <>
          <View style={common.between}>
            <Copy style={{ flex: 1 }}>Hostel announcements</Copy>
            <Switch
              accessibilityLabel="Hostel announcement push alerts"
              value={announcements ?? false}
              disabled={announcements === null || announcementBusy}
              onValueChange={async (enabled) => {
                setAnnouncementBusy(true);
                setAnnouncementError('');
                try {
                  setAnnouncements(await announcementPreference(enabled));
                } catch {
                  setAnnouncementError('Could not save announcement alerts. Try again.');
                } finally {
                  setAnnouncementBusy(false);
                }
              }}
            />
          </View>
          {announcementError && <Notice text={announcementError} error />}
          {announcementError && announcements === null && (
            <Button
              title="Retry announcement alerts"
              kind="outline"
              onPress={() => setAnnouncementRetry((n) => n + 1)}
            />
          )}
        </>
      )}
      {mode === 'live' && (
        <Button
          title="Enable notifications on this phone"
          kind="outline"
          onPress={async () => {
            await registerNotifications();
            setStatus('This phone is registered for notifications.');
          }}
        />
      )}
      <PrivacyContent />
      {supportEmail ? (
        <Button
          title="Contact support"
          kind="outline"
          onPress={() => Linking.openURL(`mailto:${supportEmail}`)}
        />
      ) : null}
      {mode === 'live' && (
        <>
          <Button title="Sign out" kind="outline" onPress={signOut} />
          <Copy size={22} bold>
            Delete account
          </Copy>
          <Notice
            error
            text="Deletion cancels your active orders and removes your account, photos, and contact details. Anonymized transaction records remain. This cannot be undone."
          />
          <Field
            label="Type DELETE to confirm"
            value={confirmation}
            onChangeText={setConfirmation}
            autoCapitalize="characters"
          />
          <Button
            title="Permanently delete my account"
            kind="danger"
            disabled={confirmation !== 'DELETE'}
            onPress={async () => {
              const { data, error: deletionError } = await backend!.functions.invoke(
                'delete-account',
                { body: {} },
              );
              if (deletionError || !data?.ok) {
                setError(
                  data?.error ??
                    'Deletion could not be completed. Reconnect and retry, or contact the team.',
                );
                return;
              }
              await backend!.auth.signOut({ scope: 'local' });
            }}
          />
        </>
      )}
    </Page>
  );
}
