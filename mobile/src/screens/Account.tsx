import React, { useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import { Button, Copy, Field, Heading, Notice, Page, common } from '../ui/components';
import { useStore } from '../state/Store';
import { backend } from '../services/backend';
import { registerNotifications } from '../services/notifications';
import { PrivacyContent } from './Auth';
import { supportEmail } from '../config';
export function AccountScreen() {
  const { state, run, signOut, mode } = useStore();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [confirmation, setConfirmation] = useState('');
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
