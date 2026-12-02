# Remaining account setup

## Google sign-in: next user step

The app uses browser-based Supabase OAuth with PKCE and a native deep-link return. Create a **Web application** client for this flow. Native token-based Google sign-in would require an Android client; that is not this implementation.

1. The Google Cloud project HostelBite has been created under the approved Gmail account. Its project ID is `first-fuze-516516-e0`. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview?project=first-fuze-516516-e0) for this project.
2. The consent form is prepared with HostelBite and the user-approved public support/developer contact `jishnuguha121@gmail.com`. The user completed policy acceptance and Google confirmed the OAuth configuration was created. Choose External audience for student Google accounts. During testing, add `jishnuguha121@gmail.com` and your test accounts where test-user configuration is offered.
3. Keep Data Access limited to `openid`, email, and profile.
4. The **Web application** OAuth client form is prepared with name HostelBite Supabase, JavaScript origin `http://localhost:8081`, and the callback below. The user must click Create and enter the generated credentials directly into Supabase; creation and provider configuration are not yet verified.
5. Add this exact authorized redirect URI:

```text
https://emjhjgcxdtrhiyoarmon.supabase.co/auth/v1/callback
```

6. Copy the client ID and secret directly into [Supabase Google provider settings](https://supabase.com/dashboard/project/emjhjgcxdtrhiyoarmon/auth/providers?provider=Google), enable Google, and save. Do not put the secret in chat, source code, or Expo variables.
7. Supabase redirects are already configured: `hostelbite://auth/callback` and `http://localhost:8081`. The default Site URL is also `http://localhost:8081`. Update this only if the actual preview or hosted web address changes.
8. Return to the chat after saving so we can test sign-in, administrator activation, and first-hostel creation.

Reference: [Supabase Google OAuth documentation](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). The app deep link belongs in Supabase redirects; Google's callback remains the HTTPS Supabase address.

## Expo and Android push

Link an Expo project you own and set `EXPO_PUBLIC_EAS_PROJECT_ID`. Configure the public Supabase values for EAS preview/production environments. Set up Firebase Cloud Messaging v1 for the Android package and Expo credentials. No paid build or plan has been started.

This app requests notification permission when the student selects Enable notifications and currently requires a physical phone for registration. Test an installed development/preview build, not Expo Go. See [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/).

Generate a strong `HB_WORKER_SECRET` privately, save it in Supabase Edge Function secrets, and store the same value in Supabase Vault for scheduled pg_net requests. Never add it to client variables. The dispatcher expects `Authorization: Bearer <worker secret>`. Schedule its HTTP invocation once a minute after credentials are ready. The independent SQL order-expiry job is already active. Set `EXPO_ACCESS_TOKEN` if enabling Expo push security.

## Before inviting students

Add real hostel names through the admin app after sign-in. Set `EXPO_PUBLIC_SUPPORT_EMAIL` to your team's student-facing inbox, publish privacy/deletion information, and finish `VALIDATION.md` checks. The administrator email is not automatically published as support.
