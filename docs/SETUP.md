# Remaining account setup

## Google sign-in: configured

Verified on 3 December 2026: Google sign-in returned to the web app, activated the administrator account, and survived a page reload. Native Android callbacks still need device testing.

- Google project: `first-fuze-516516-e0` (HostelBite).
- OAuth client: Web application, HostelBite Supabase. This app uses browser-based OAuth with PKCE, not native Google token sign-in.
- User-approved consent support/developer contact: `jishnuguha121@gmail.com`.
- Google callback: `https://emjhjgcxdtrhiyoarmon.supabase.co/auth/v1/callback`.
- Local JavaScript origin and Supabase default Site URL: `http://localhost:8081`.
- Supabase redirect allowlist: `http://localhost:8081` and `hostelbite://auth/callback`.
- Google provider: enabled; client credentials were entered directly by the user. Never put the client secret in chat, source code, or Expo variables.

Keep access limited to basic identity (name/profile/email). Review Google testing audience/test-user configuration before inviting more accounts. Update explicit redirects and the default Site URL when a hosted web address is introduced.

Reference: [Supabase Google OAuth documentation](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

## Expo and Android push

Link an Expo project you own and set `EXPO_PUBLIC_EAS_PROJECT_ID`. Configure the public Supabase values for EAS preview/production environments. Set up Firebase Cloud Messaging v1 for the Android package and Expo credentials. No paid build or plan has been started.

This app requests notification permission when the student selects Enable notifications and currently requires a physical phone for registration. Test an installed development/preview build, not Expo Go. See [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/).

Generate a strong `HB_WORKER_SECRET` privately, save it in Supabase Edge Function secrets, and store the same value in Supabase Vault for scheduled pg_net requests. Never add it to client variables. The dispatcher expects `Authorization: Bearer <worker secret>`. Schedule its HTTP invocation once a minute after credentials are ready. The independent SQL order-expiry job is already active. Set `EXPO_ACCESS_TOKEN` if enabling Expo push security.

## Before inviting students

Add real hostel names through the admin app after sign-in. Set `EXPO_PUBLIC_SUPPORT_EMAIL` to your team's student-facing inbox, publish privacy/deletion information, and finish `VALIDATION.md` checks. The administrator email is not automatically published as support.
