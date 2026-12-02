export const appMode = process.env.EXPO_PUBLIC_APP_MODE === 'demo' ? 'demo' : 'live';
export const backendUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
export const configured =
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(backendUrl) &&
  publishableKey.startsWith('sb_publishable_');
export const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '';
