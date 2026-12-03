import 'react-native-url-polyfill/auto';
import { createClient, processLock } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import { appMode, backendUrl, configured, publishableKey } from '../config';
import { secureStorage } from './secureStorage';
import type { Marketplace } from '../domain/marketplace';
import { fetchWithDeadline } from './network';
WebBrowser.maybeCompleteAuthSession();
export const backend =
  appMode === 'live' && configured
    ? createClient(backendUrl, publishableKey, {
        global: { fetch: fetchWithDeadline },
        auth: {
          storage: secureStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: Platform.OS === 'web',
          flowType: 'pkce',
          lock: processLock,
        },
      })
    : null;
export async function signInWithGoogle() {
  if (!backend) throw new Error('The live service has not been configured.');
  const redirectTo =
    Platform.OS === 'web'
      ? window.location.origin
      : AuthSession.makeRedirectUri({ scheme: 'hostelbite', path: 'auth/callback' });
  const { data, error } = await backend.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: Platform.OS !== 'web' },
  });
  if (error) throw error;
  if (Platform.OS === 'web') return;
  if (!data.url) throw new Error('Google sign-in could not be opened.');
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return;
  const callback = new URL(result.url);
  const code = callback.searchParams.get('code');
  if (!code)
    throw new Error(
      callback.searchParams.get('error_description') ?? 'Sign-in did not return a valid code.',
    );
  const { error: exchangeError } = await backend.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
}
const photos = new Map<string, { url: string; expires: number }>();
export function clearPhotoCache() {
  photos.clear();
}
export async function hydratePhotos(state: Marketplace): Promise<Marketplace> {
  if (!backend) return state;
  const paths = [
    ...new Set(state.listings.map((l) => l.photo).filter((p) => p && !p.startsWith('http'))),
  ];
  const missing = paths.filter((p) => !photos.has(p) || photos.get(p)!.expires < Date.now());
  for (let i = 0; i < missing.length; i += 100) {
    const { data, error } = await backend.storage
      .from('listing-photos')
      .createSignedUrls(missing.slice(i, i + 100), 3600);
    if (!error)
      for (const item of data ?? [])
        if (item.path && item.signedUrl)
          photos.set(item.path, { url: item.signedUrl, expires: Date.now() + 50 * 60_000 });
  }
  return {
    ...state,
    listings: state.listings.map((l) => ({
      ...l,
      photoPath: l.photo,
      photo: photos.get(l.photo)?.url ?? '',
    })),
  };
}
export async function uploadPhoto(uri: string, userId: string): Promise<string> {
  if (!backend) throw new Error('The live service is unavailable.');
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(uri);
  if (!match) throw new Error('Choose a JPEG, PNG, or WebP product photo.');
  const binary = atob(match[2]);
  if (binary.length > 2 * 1024 * 1024) throw new Error('Choose a photo smaller than 2 MB.');
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const path = `${userId}/${Crypto.randomUUID()}.${match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg'}`;
  const { error } = await backend.storage
    .from('listing-photos')
    .upload(path, bytes.buffer, { contentType: match[1], upsert: false });
  if (error) throw new Error('Photo upload failed. Check your connection and try again.');
  return path;
}
