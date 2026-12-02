# Remaining account setup

## Google sign-in: next user step

The app uses browser-based Supabase OAuth with PKCE and a native deep-link return. Create a **Web application** client for this flow. Native token-based Google sign-in would require an Android client; that is not this implementation.

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview) and select or create a HostelBite project.
2. Configure Branding with HostelBite and your support/contact email. Choose External audience for student Google accounts. During testing, add `jishnuguha121@gmail.com` and your test accounts where test-user configuration is offered.
3. Keep Data Access limited to `openid`, email, and profile.
4. In Clients, create a **Web application** OAuth client named HostelBite Supabase. For the web preview, add JavaScript origin `http://localhost:8081`.
5. Add this exact authorized redirect URI:

```text
https://emjhjgcxdtrhiyoarmon.supabase.co/auth/v1/callback
```

6. Copy the client ID and secret directly into [Supabase Google provider settings](https://supabase.com/dashboard/project/emjhjgcxdtrhiyoarmon/auth/providers?provider=Google), enable Google, and save. Do not put the secret in chat, source code, or Expo variables.
7. In Supabase Authentication > URL Configuration, allow `hostelbite://auth/callback` and `http://localhost:8081`. Use the actual origin if the preview port changes. Keep redirect entries specific.
8. Return to the chat after saving so we can test sign-in, administrator activation, and first-hostel creation.

Reference: [Supabase Google OAuth documentation](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). The app deep link belongs in Supabase redirects; Google's callback remains the HTTPS Supabase address.

## Expo and Android push

Link an Expo project you own and set `EXPO_PUBLIC_EAS_PROJECT_ID`. Configure the public Supabase values for EAS preview/production environments. Set up Firebase Cloud Messaging v1 for the Android package and Expo credentials. No paid build or plan has been started.

This app requests notification permission when the student selects Enable notifications and currently requires a physical phone for registration. Test an installed development/preview build, not Expo Go. See [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/).

Generate a strong `HB_WORKER_SECRET` privately, save it in Supabase Edge Function secrets, and store the same value in Supabase Vault for scheduled pg_net requests. Never add it to client variables. The dispatcher expects `Authorization: Bearer <worker secret>`. Schedule its HTTP invocation once a minute after credentials are ready. The independent SQL order-expiry job is already active. Set `EXPO_ACCESS_TOKEN` if enabling Expo push security.

## Before inviting students

Add real hostel names through the admin app after sign-in. Set `EXPO_PUBLIC_SUPPORT_EMAIL` to your team's student-facing inbox, publish privacy/deletion information, and finish `VALIDATION.md` checks. The administrator email is not automatically published as support.
