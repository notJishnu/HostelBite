# HostelBite

Android-first packaged-food marketplace for KIIT hostels, built with Expo, React Native, TypeScript, and Supabase.

## Current milestone: Phase 3 acceptance in progress; Android preview 0.5.0 installed

The app includes same-hostel listings, a single-seller cart, orders, seller acceptance, fixed pickup deadlines, cancellation, order chat, reviews, following, reports, seller suspension, profile changes, and admin-created hostels. Live mode uses authenticated server operations; demo mode remains available separately.

On 2 December 2026 the five database migrations and both Edge Functions were deployed to project `emjhjgcxdtrhiyoarmon`. All 17 private tables have RLS, photos use a private bucket, expiry and maintenance jobs are scheduled, and realtime invalidation is enabled. The administrator account `jishnuguha121@gmail.com` signed in successfully on 3 December 2026, activated its server-assigned role, and retained its session after a page reload.

Phase 1 adds server-paged search and sorting, seller tools, photo compression, safe network recovery, recipient-aware push, automatic health scans/admin alerts, and coarse app-error reporting. Phase 2 adds trust and retention features with migrations 014–016 deployed. The combined 0.4.0 APK is installed on the user's realme phone; retained sign-in, new screens, notification navigation, native background/read behavior and network recovery are verified. The downloadable local file is `artifacts/HostelBite.apk`. KP-12 remains the first live hostel. See `docs/PHASE2.md` for release evidence and broader pilot QA follow-ups.

Phase 3 adds a consistent visual system, improved food cards and filter sheets, two-step onboarding, product photo guidance and explainable recommendations with migration 017 deployed. Release candidate 0.5.0 / build 4 is installed with app data retained. Native acceptance is in progress; the candidate is `artifacts/HostelBite-0.5.0.apk`. The unversioned download still points to the previously validated release until acceptance finishes. See `docs/PHASE3.md`.

## Run

Use Node 24 LTS. From `mobile`, run `npm ci`, copy `.env.example` to `.env` if needed, set the public Supabase URL/publishable key, then `npm start`. The local `.env` already contains the project connection and is ignored by Git. Never put a service-role key or Google client secret in Expo variables.

For the isolated demo in PowerShell:

```powershell
cd mobile
$env:EXPO_PUBLIC_APP_MODE = 'demo'
npm start
```

For live mode, set `EXPO_PUBLIC_APP_MODE` to `live`. Native Google redirects and push require an installed development/preview build. `npm run web` provides a browser preview; the production app is Android-first.

## Verify

Local release hardening, support, membership verification, food information and monitoring changes are tracked in [the hardening report](docs/HARDENING_REPORT.md). Hosted staging, full load acceptance and production backup/alert activation remain pending; see [release operations](docs/RELEASE_OPERATIONS.md).

The [11 December launch check](docs/LAUNCH_CHECK_2026-12-11.md) verifies successful remote CI and records unresolved hosted APIs, missing branch protection and inactive incident alerts. Public launch is not yet approved by these checks.

```powershell
cd mobile
npm run typecheck
npm run test:all
npm run export:android
npm run export:web
node scripts/live-boundary-check.mjs
```

The regular suite contains 78 tests; eight additional PostgreSQL tests exercise independent sessions and recovery. Phase 3 implementation and release checks are tracked in `docs/PHASE3.md`. Phase 2 release evidence is in `docs/PHASE2.md`. The roadmap is available as `docs/HostelBite-Phases-2-3-4.docx`. The live boundary check uses only the public connection and no user session. See `docs/VALIDATION.md` for evidence and limitations.

## Build and setup

`mobile/eas.json` separates demo, development, preview APK, and production AAB profiles. Expo project `@jishnu_guha/hostelbite` is linked, and preview credentials/environment are configured. No paid plan has been enabled. Production environment and store publication remain separate from the preview APK.

Follow `docs/SETUP.md` for Google OAuth and remaining setup. `docs/BACKEND.md` explains the deployed architecture. `PRODUCT.md` and `DESIGN.md` retain the product and visual specifications.
