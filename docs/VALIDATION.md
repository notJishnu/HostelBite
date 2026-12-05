# Verification — updated 5 December 2026

Phase 3 implementation has 50 passing tests, strict TypeScript checks and a successful Android bundle export. Migration 017 is deployed and its anonymous/authenticated grants were verified in the dashboard. Mobile browser checks cover compact discovery, the filter sheet, two-step onboarding and existing save/bag actions. Native Phase 3 acceptance and a replacement APK remain pending; see PHASE3.md. The device still has Phase 2 version 0.4.0.

Phase 2 has 47 passing tests, strict TypeScript checks and a successful final Android bundle export. Migrations 014–016 are deployed; all tested endpoints reject anonymous access. Core live two-account browser acceptance passed, including image upload, order/chat/review/repeat flows, report decisions, private-note isolation and hidden-review submission state. The combined 0.4.0 / build 3 APK is installed on the realme RMX3842. Android verified the package version and retained notification permission; the user confirmed retained sign-in, new screens, notification tap navigation and network recovery. The native chat read marker stayed false in the background and became true after opening the conversation. Test records are hidden and excluded from real seller metrics. See PHASE2.md for evidence, the test-only cleanup audit attribution limitation, and broader pilot QA follow-ups. The evidence below also records the earlier Phase 1 checks.

## Earlier Phase 1 checks

- Strict TypeScript check and all 39 tests pass: 17 PostgreSQL/RLS/queue/monitoring/page tests, 10 domain tests, 3 pending-command tests, 5 notification tests, 2 cache tests, and 2 network-deadline tests.
- Local paging scale check: 1,000 listings, 20 reads, page size 20, response below 15 KB; measured p95 approximately 5 ms with PGlite. This does not measure hosted multi-connection load.
- Android export passes. Mobile-width browser checks cover discovery/filter recovery, seller inventory empty state, and invalid listing submission. The final browser run has no rendering errors.
- Live HTTP checks: both Edge Functions and the snapshot/page/detail/monitoring/seller-summary/diagnostic RPCs reject anonymous requests with 401.
- Migrations 001–013 are deployed. New diagnostic/alert tables use RLS and revoke direct student access. The health monitor is active every five minutes, and push dispatch every minute.
- Google browser sign-in, verified admin activation, session reload and KP-12 creation were observed earlier. No invented real rooms or sample products were inserted.
- The realme RMX3842 was updated to 0.3.0 / build 2 with app data preserved. Android notification permission, token registration, scheduled push receipt and tap-to-open were confirmed. The priority fix was tested through the actual minute worker.
- The user deferred APK building and installation until Phase 2 is complete; the queued build was cancelled. The phone remains on 0.3.0 / build 2. Resume instructions are in PHASE1.md.

PGlite runs real SQL/PLpgSQL with mocked Auth/Storage schemas. It does not verify hosted cron timing or real concurrent database connections. Stock-conflict tests are sequential; do not describe them as a live two-device test.

## Pilot acceptance still required

Real two-account purchase/chat/pickup/expiry, real photo upload, order/listing-specific notification navigation, process-kill retry recovery, weak-network behavior, TalkBack, large-font behavior, native sign-out/account switching, and disposable-user deletion need dedicated acceptance checks. These are separate from Phase 1 code implementation completion.

Before a broad rollout, run an authenticated hosted load test and paginate the remaining snapshot collections as needed. Native OS crash-stack collection and external email/SMS alert delivery are not part of the current monitoring implementation.

The local `mobile/scripts/preview-check.mjs` expects an isolated demo web export; it must not be run against a live sign-in screen. Screenshots/build artifacts remain ignored by Git.

## Dependency report

The initial `npm audit --omit=dev` reports three related moderate findings: Expo → @expo/fingerprint → minimatch 10.2.6 (GHSA-g3hv-75wg-m249, glob-pattern amplification denial of service). No high or critical findings in that report. npm proposes a major downgrade to Expo 52, which is incompatible with this SDK 58 project. Do not force that downgrade. Recheck upstream fixes before a release; this use is in build fingerprint tooling, not a student-facing glob input. No blanket override has been applied without compatibility verification.
