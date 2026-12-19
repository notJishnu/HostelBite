import { useEffect, useState } from 'react';
import { Alert, Button, Text, View } from 'react-native';
import * as Sentry from '@sentry/react-native';
import { crashReportingEnabled } from '../services/crashReporting';

export default function NativeCrashTest() {
  const [previousCrash, setPreviousCrash] = useState<boolean | null>(null);

  useEffect(() => {
    Sentry.crashedLastRun()
      .then(setPreviousCrash)
      .catch(() => setPreviousCrash(null));
  }, []);

  return (
    <View
      style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: 'white' }}
    >
      <Text style={{ fontSize: 22, fontWeight: 'bold' }}>HostelBite native crash test</Text>
      <Text>{crashReportingEnabled ? 'Sentry configured' : 'Sentry configuration missing'}</Text>
      <Text>
        {previousCrash === true
          ? 'Previous native crash detected. Check Sentry for the event.'
          : previousCrash === false
            ? 'No previous native crash detected.'
            : 'Previous crash status unavailable.'}
      </Text>
      <Button
        title="Trigger native test crash"
        disabled={!crashReportingEnabled || __DEV__}
        onPress={() =>
          Alert.alert('Crash the test app?', 'Reopen this test app after it closes.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Trigger crash', style: 'destructive', onPress: () => Sentry.nativeCrash() },
          ])
        }
      />
    </View>
  );
}
