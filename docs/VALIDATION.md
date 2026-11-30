# First milestone verification

## Automated

- TypeScript strict type-check.
- Ten Node test cases exercise domain invariants, including concurrent competing requests simulated in sequence, timeout boundaries, and authorization failures.
- Expo Metro Android Hermes bundle and web export. These are bundles, not an installed APK.
- `mobile/scripts/preview-check.mjs` serves the web export on an ephemeral loopback port and runs headless Chrome. Screenshots are written under `mobile/artifacts/` (gitignored). Requires installed Chrome. It tests onboarding, persistent order creation, participant chat, seller acceptance, completion, review, hostel creation, and selling suspension. Captures compact/large and light/dark previews.

Run browser check after `npm run export:web`: `node scripts/preview-check.mjs`. It uses a fresh browser context with demo data and makes no remote mutations.

## Not yet verified

No Android SDK/emulator is available in the development environment. Test on a physical Android device before sharing the pilot: system Back, keyboard avoidance, safe areas, TalkBack, font scaling, image picker permissions, persistence after process kill, resume after deadlines, and performance with realistic listing counts. Web screenshots are not native Android evidence.

No live backend, authentication, push delivery, server concurrency, or cloud storage has been implemented or tested. No production deployment or APK build has occurred.

## Dependency report

The initial `npm audit --omit=dev` reports three related moderate findings: Expo → @expo/fingerprint → minimatch 10.2.6 (GHSA-g3hv-75wg-m249, glob-pattern amplification denial of service). No high or critical findings in that report. npm proposes a major downgrade to Expo 52, which is incompatible with this SDK 58 project. Do not force that downgrade. Recheck upstream fixes before a release; this use is in build fingerprint tooling, not a student-facing glob input. No blanket override has been applied without compatibility verification.
