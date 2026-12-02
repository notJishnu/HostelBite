# Verification - updated 3 December 2026

## Automated checks

- Strict TypeScript check passed.
- 25 tests passed: 10 local domain tests, 12 PostgreSQL/RLS/queue/realtime tests with PGlite, and 3 pending-command recovery tests.
- Live-mode Android Hermes and web exports passed. These are bundles, not an installed APK.
- Hosted verification: 17 private tables with RLS, zero unprotected private tables, two active schedules, a private photo bucket, realtime publication, and anonymous command execution denied.
- Browser smoke check: the live sign-in screen renders, and privacy/community information opens before authentication. The default Site URL and both explicit redirect entries were verified in Supabase.
- Google OAuth browser test (3 December): completed Google consent, returned to the app, exchanged the authorization code, loaded the administrator onboarding screen, and retained the signed-in state after reload. No hostel or room was invented for onboarding.
- Live HTTP checks: both Edge Functions reject unauthenticated POSTs with 401; anonymous `hb_snapshot` also returns 401.

PGlite runs real SQL and PL/pgSQL with mocked Auth/Storage schemas and roles. It does not test hosted cron or multi-connection races. Competing requests are simulated sequentially. Hosted cron configuration was checked, but timed expiry with real authenticated orders has not yet been observed.

The earlier `mobile/scripts/preview-check.mjs` requires a demo-mode web export in `dist`. It must not be run against a live-mode sign-in screen. Screenshots and build artifacts are ignored by Git.

## Not yet verified

Native Google callbacks/session refresh/logout, process-kill retry recovery, authenticated cross-device purchases/chat, real photo uploads, account deletion, scheduled push delivery, and notification taps need end-to-end tests. Google provider credentials are saved and verified through browser sign-in; push credentials remain pending.

No Android SDK/emulator is configured, no APK has been produced, and no physical-device validation has occurred. Test Back navigation, keyboard avoidance, safe areas, TalkBack, font scaling, image picker permissions, persistence/resume, and realistic listing/history sizes. Web exports do not replace native testing.

## Dependency report

The initial `npm audit --omit=dev` reports three related moderate findings: Expo → @expo/fingerprint → minimatch 10.2.6 (GHSA-g3hv-75wg-m249, glob-pattern amplification denial of service). No high or critical findings in that report. npm proposes a major downgrade to Expo 52, which is incompatible with this SDK 58 project. Do not force that downgrade. Recheck upstream fixes before a release; this use is in build fingerprint tooling, not a student-facing glob input. No blanket override has been applied without compatibility verification.
