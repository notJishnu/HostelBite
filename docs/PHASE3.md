# Phase 3 — Premium experience

Started 5 December 2026. The seven Phase 3 areas are implemented. Android preview 0.5.0 / build 4 is now installed on the realme RMX3842 with existing app data preserved. Final native acceptance is in progress; this phase is not yet declared release-complete.

## Implemented

- Shared design tokens for spacing, typography, shapes, touch targets and reading width, preserving the cream/orange/cocoa identity and warm dark theme.
- Stronger heading hierarchy, input focus feedback and a reusable food card with readable price, stock and pickup room.
- Compact discovery header with saved-food and bag controls. Search/categories stay visible; budget/payment/sort controls move into a scrollable bottom sheet with reset and active-filter summary.
- Native modal sheet with Android Back, close/backdrop dismissal, accessibility escape, safe-area padding and a short entrance motion that honors reduced motion. No new animation dependency.
- Two-step hostel setup, preserved input on Back, original server validation, visible room/privacy explanation and fixed pickup-window guidance. The first-hostel administrator flow remains available.
- In-form product photography guidance, existing image compression preserved, and photo placeholders that recover when the URI changes.
- Explainable recommendations based only on the current buyer’s saved food, followed sellers and completed non-validation orders. A separate authenticated RPC considers the entire eligible inventory and returns at most four candidates, independent of feed pagination. It excludes own items, inactive hostels, unavailable/hidden inventory and closed, suspended or deleted sellers. The app suppresses generic cold-start candidates rather than duplicating the feed. Suggestions fail independently of normal browsing.
- Privacy copy explains recommendation data use. No external ML service or paid subscription was added.

## Server deployment

Migration `202612050017_recommendations.sql` applied successfully to `emjhjgcxdtrhiyoarmon` on 5 December 2026. Dashboard verification showed anonymous execution denied, authenticated execution allowed, security definer enabled and a fixed empty search path. Existing migrations 001–016 were not replayed. Reconcile manually deployed migrations before any future CLI migration push.

## Validation

- Strict TypeScript passes for the release candidate.
- 50 automated tests passed, including real PostgreSQL-function execution in PGlite: recommendation ranking beyond a 20-item page, private buyer signals, moderation/suspension exclusions and denied anonymous execution.
- Android bundle export passed. This is compilation/export evidence, not an APK installation.
- Browser phone preview at 390×844: discovery, sheet sorting/reset, onboarding validation, Back preserving entered text, completed demo setup, save-food feedback and add-to-bag feedback checked.
- Browser preview at 320×740: single-column discovery and navigation checked. Demo records remain explicitly labeled; no live order or profile was changed for these UI checks.
- Live browser Google sign-in and authenticated KP-12 discovery pass. There is currently no eligible live inventory, so discovery correctly shows its empty state and does not fabricate personal recommendations.
- Android configuration introspection verifies `expo_system_ui_user_interface_style=automatic`. Added the SDK-compatible `expo-system-ui` package, which Expo requires for Android automatic themes.
- Both palettes pass 4.5:1 normal-text contrast checks for body, secondary text, input placeholder, primary action, selected surface, success and error roles. The lowest measured pair was 4.88:1.
- Native 0.5.0 checks completed: retained sign-in, dark discovery, filter sheet layout/safe areas, price sorting, active-filter summary, reset and Android system Back dismissal.
- User confirmed that both Light and Dark themes switch correctly and filter controls remain readable/reachable with larger text. Light mode was also inspected through the local USB mirror.
- Native acceptance exposed an edge-to-edge keyboard defect: focusing the product-name input could leave it beneath the keyboard. Fixed in 0.5.1 with keyboard avoidance on Android and a scoped focused-input reveal after keyboard/layout changes. The reveal uses actual viewport/keyboard bounds and does not animate. A replacement APK is building; the native fix must pass before final acceptance.
- User confirmed TalkBack focus stays within the sheet and returns to Filters on dismissal, Remove animations suppresses sliding, and a real packaged-food photo produces a clear preview without publishing a test listing.
- Native review also found bottom tab labels clipped by the undersized custom bar. The final 0.5.1 candidate gives icons/labels their own scalable height plus the system bottom inset and hides the bar while editing with the keyboard open. The earlier keyboard-only build `3c9126d8-9b5f-4505-ba8b-b95526d15f2f` was cancelled before installation; final candidate build is `e1f0f4ef-8c39-4d0d-8f25-cea319e669da`. Strict TypeScript checks pass with both fixes.
- Live HTTP boundary checks pass for all 13 tested services/RPCs, including `hb_recommendations_v1`, with unauthenticated/anonymous requests rejected (401).
- Hosted nonempty recommendation acceptance passed via `supabase/verify-phase3-recommendations.sql`: the actual `authenticated` role returned the current buyer's saved-food explanation, at most four results and same-hostel eligible stock. All synthetic rows were rolled back within the probe; a separate dashboard query confirmed zero probe profiles/listings remained. No existing profile, order or audit record was edited, and no test product was committed to the public feed. Browser/native client discovery currently has no eligible live stock; nonempty card rendering was checked in the isolated demo.

## Android release candidate

- Expo build: `fc1b6e1a-b9e0-40bb-8215-983cc00b12ce` (finished).
- Package: `com.hostelbite.app`, version 0.5.0, version code 4.
- Local candidate: `artifacts/HostelBite-0.5.0.apk`, 79,279,131 bytes.
- SHA-256: `EA564FCEC63262C8B43B7B2C0C9F37262FAEAA1921C15F1B6C3ADD43BAE18244`.
- First installation attempt failed Android verification. The user confirmed the second attempt on the phone; ADB returned Success. Package inspection confirms 0.5.0 / build 4 and retained notification permission. No uninstall or data clear was used.
- `HostelBite.apk` still points to the previous known-good release pending final acceptance. The 0.4.0 versioned APK is preserved.

## Remaining release acceptance

The archived `artifacts/HostelBite-0.5.1.apk` passed a native smoke test on a realme RMX3842 running Android 16. Its SHA-256 is `1FCFD7BED94FD23175AD5688FB1678AF228AA7F377251F04A878198F7A78378D`, which matched the installed APK. Android verification rejected the first reinstall. The approved retry succeeded in place and reported version 0.5.1, code 5. Cold launch, retained live sign-in, notification permission, and visible tab labels passed. The focused product-name field ended 48 pixels above the open keyboard. Android Back dismissed the keyboard and returned to the tab view. The listing form was left unsaved.

Fresh Google sign-in also passed on this archived APK. After local sign-out, the app opened Google OAuth in Chrome and returned to the signed-in Explore and Orders tabs. A live two-account order and push delivery with notification tap-through still need a second authorized test account. The archived APK contains no Sentry native libraries or SDK markers. Crash delivery needs a newer build configured for Sentry and confirmation that its native event reached the dashboard. Repeat native acceptance on the final launch build.

- Review the final light/dark UI on Android, including real seller photos and long/large text.
- Verify TalkBack focus isolation/restoration, hardware/system Back, reduced motion, keyboard/safe areas and listing photo selection on the device.
- Confirm authenticated recommendation rendering against live inventory and error/retry recovery.
- Build the next Expo preview APK and install it, then repeat sign-in retention, push navigation and offline recovery checks. Do not overwrite the known-good downloadable APK until the replacement has passed release checks.

Phase 3 is not yet declared release-complete..
