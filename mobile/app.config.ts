import type { ConfigContext, ExpoConfig } from 'expo/config';
export default ({ config }: ConfigContext): ExpoConfig => {
  const demo = process.env.EXPO_PUBLIC_APP_MODE === 'demo';
  if (process.env.EAS_BUILD_PROFILE === 'production' && demo)
    throw new Error('A demo cannot be built with the production profile.');
  if (process.env.EAS_BUILD_PROFILE && !demo) {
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
    name: demo ? 'HostelBite Demo' : 'HostelBite',
    slug: 'hostelbite',
    version: '0.5.1',
    android: {
      ...config.android,
      versionCode: 5,
      ...(process.env.GOOGLE_SERVICES_JSON
        ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
        : {}),
    },
    extra: {
      ...config.extra,
      ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID
        ? { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } }
        : {}),
    },
    plugins: [...(config.plugins ?? []), ['expo-notifications', { defaultChannel: 'marketplace' }]],
  };
};
