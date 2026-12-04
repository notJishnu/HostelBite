# HostelBite

Android-first packaged-food marketplace for KIIT hostels, built with Expo, React Native, TypeScript, and Supabase.

## Current milestone: Phase 2 implementation complete, Android release pending

The app includes same-hostel listings, a single-seller cart, orders, seller acceptance, fixed pickup deadlines, cancellation, order chat, reviews, following, reports, seller suspension, profile changes, and admin-created hostels. Live mode uses authenticated server operations; demo mode remains available separately.

On 2 December 2026 the five database migrations and both Edge Functions were deployed to project `emjhjgcxdtrhiyoarmon`. All 17 private tables have RLS, photos use a private bucket, expiry and maintenance jobs are scheduled, and realtime invalidation is enabled. The administrator account `jishnuguha121@gmail.com` signed in successfully on 3 December 2026, activated its server-assigned role, and retained its session after a page reload.

Phase 1 adds server-paged search and sorting, seller tools, photo compression, safe network recovery, recipient-aware push, automatic health scans/admin alerts, and coarse app-error reporting. The live Phase 1 backend is deployed, and scheduled push delivery and opening the app were confirmed on the user's realme phone. APK building and installation are deferred until Phase 2 is complete; the phone remains on 0.3.0. KP-12 is the first live hostel; the administrator will enter their room later. See `docs/PHASE1.md` for implementation evidence and the remaining pilot acceptance tests.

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

```powershell
cd mobile
npm run typecheck
npm run test:all
npm run export:android
npm run export:web
node scripts/live-boundary-check.mjs
```

There are 47 domain, PostgreSQL, retry, notification, cache-isolation, network-deadline and retention tests. Phase 2 implementation, deployed migrations 014–015, live two-account acceptance and remaining native checks are tracked in `docs/PHASE2.md`. The roadmap is available as `docs/HostelBite-Phases-2-3-4.docx`. The live boundary check uses only the public connection and no user session. See `docs/VALIDATION.md` for evidence and limitations.

## Build and setup

`mobile/eas.json` separates demo, development, preview APK, and production AAB profiles. Expo project `@jishnu_guha/hostelbite` is linked, and preview credentials/environment are configured. No paid plan has been enabled. Production environment and store publication remain separate from the preview APK.

Follow `docs/SETUP.md` for Google OAuth and remaining setup. `docs/BACKEND.md` explains the deployed architecture. `PRODUCT.md` and `DESIGN.md` retain the product and visual specifications.
