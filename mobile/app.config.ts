import type { ConfigContext, ExpoConfig } from 'expo/config';
export default ({ config }: ConfigContext): ExpoConfig => {
  const demo = process.env.EXPO_PUBLIC_APP_MODE === 'demo';
  const profile = process.env.EAS_BUILD_PROFILE;
  const crashTest =
    profile === 'crash-test' || (!profile && process.env.HB_NATIVE_CRASH_TEST === '1');
  const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (
    crashTest &&
    (demo ||
      !sentryDsn?.startsWith('https://') ||
      !process.env.SENTRY_ORG ||
      !process.env.SENTRY_PROJECT)
  ) {
    throw new Error(
      'The crash-test profile requires an HTTPS Sentry DSN, organization, and project.',
    );
  }
  if (profile === 'staging') {
    const stagingRef = process.env.HB_STAGING_PROJECT_REF;
    if (
      !stagingRef ||
      stagingRef === 'emjhjgcxdtrhiyoarmon' ||
      process.env.EXPO_PUBLIC_SUPABASE_URL !== `https://${stagingRef}.supabase.co`
    )
      throw new Error(
        'Staging requires a separate Supabase project matching HB_STAGING_PROJECT_REF.',
      );
  }
  if (profile === 'production' && demo)
    throw new Error('A demo cannot be built with the production profile.');
  if (profile && !demo && !crashTest) {
    if (
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '') ||
      !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')
    )
      throw new Error(
        'Configure the public Supabase URL and publishable key in the EAS build environment.',
      );
  }
  return {
    ...config,
    name: crashTest ? 'HostelBite Crash Test' : demo ? 'HostelBite Demo' : 'HostelBite',
    slug: 'hostelbite',
    version: '0.5.1',
    android: {
      ...config.android,
      versionCode: 5,
      ...(crashTest ? { package: 'com.hostelbite.crashtest' } : {}),
      ...(!crashTest && process.env.GOOGLE_SERVICES_JSON
        ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
        : {}),
    },
    ...(crashTest
      ? {
          scheme: 'hostelbite-crash-test',
          ios: { ...config.ios, bundleIdentifier: 'com.hostelbite.crashtest' },
        }
      : {}),
    extra: {
      ...config.extra,
      nativeCrashTest: crashTest,
      ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID
        ? { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } }
        : {}),
    },
    plugins: [
      ...(config.plugins ?? []),
      ['expo-notifications', { defaultChannel: 'marketplace' }],
      ...(!demo && sentryDsn
        ? [
            [
              '@sentry/react-native/expo',
              { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT },
            ] as [string, Record<string, unknown>],
          ]
        : []),
    ],
  };
};
