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

Expo project `@jishnu_guha/hostelbite` is linked in `mobile/app.json` (ID `7379f85c-e6a8-458f-b55f-e0e5ea1dc420`). The public Supabase URL and publishable key are configured in the EAS preview environment, and an Android signing keystore was generated on Expo. Configure the production environment separately before a production build. No paid plan has been enabled.

Firebase Cloud Messaging v1 is configured for Android package `com.hostelbite.app` in Firebase project `first-fuze-516516-e0` on the no-cost Spark plan. The matching `google-services.json` is saved as the EAS preview file variable `GOOGLE_SERVICES_JSON`, and the dedicated FCM service-account key is assigned in Expo. Live EAS builds reject missing public Supabase settings. The linked project ID is available to notifications without a separate local environment override.

This app requests notification permission when the student selects Enable notifications and currently requires a physical phone for registration. Test an installed development/preview build, not Expo Go. See [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/).

The user saved `HB_WORKER_SECRET` privately in Supabase Edge Function secrets and the matching value in Vault as `hostelbite_push_worker_secret`. The dispatcher runs once a minute and its authorization was verified with HTTP 200. Never add these values to client variables. `supabase/configure-push.sql` configures the job; `supabase/configure-monitoring.sql` runs operational checks every five minutes. Set `EXPO_ACCESS_TOKEN` separately if enabling Expo push security.

## Before inviting students

KP-12 is already added. Add additional real hostel names through the admin app; the first administrator will enter their room later. Set `EXPO_PUBLIC_SUPPORT_EMAIL` to your team's student-facing inbox, publish privacy/deletion information, and finish `VALIDATION.md` checks. The administrator email is not automatically published as support.
