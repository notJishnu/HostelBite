import type { ConfigContext, ExpoConfig } from 'expo/config';
export default ({ config }: ConfigContext): ExpoConfig => {
  const demo = process.env.EXPO_PUBLIC_APP_MODE === 'demo';
  if (process.env.EAS_BUILD_PROFILE === 'production' && demo)
    throw new Error('A demo cannot be built with the production profile.');
  return {
    ...config,
    name: demo ? 'HostelBite Demo' : 'HostelBite',
    slug: 'hostelbite',
    version: '0.2.0',
    extra: {
      ...config.extra,
      ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID
        ? { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } }
        : {}),
    },
    plugins: [...(config.plugins ?? []), ['expo-notifications', { defaultChannel: 'marketplace' }]],
  };
};
