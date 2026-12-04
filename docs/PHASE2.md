# Phase 2 — trust and retention

Updated 5 December 2026. Phase 2 implementation, core live two-account acceptance, Android installation and core native smoke checks are complete. HostelBite 0.4.0 / Android build 3 is installed on the user's realme RMX3842 with app data preserved.

## Implemented

- Seller profile route with hostel/room, availability, payment options, followed status, paged food, completed-pickup totals, rating distribution and review sorting.
- Saved food and followed sellers in one destination, with separate tabs. Saved food has explicit set/remove commands, account ownership and hostel-change cleanup.
- Completed-purchase reviews with buyer edits, seller replies, edit labels and review reporting. Hidden reviews cannot be edited or replied to. Product screens show three reviews and link to the full seller profile.
- Categorized listing/review reports, duplicate-open-report prevention, a submission rate limit, open/under-review/closed statuses, reporter-visible decisions, private admin notes and audit events. The existing admin screen links into the new queue.
- Transparent evidence badges: Established seller requires 10 completed pickups; Well reviewed requires at least 5 visible reviews with an unrounded average of at least 4.5. Badges do not certify food safety. Counts come from server history, not the loaded order page.
- Repeat-order preparation checks current listing details, stock, price, seller and hostel. It explains omitted items, reduced quantities and price changes, refuses to overwrite a nonempty bag and requires the buyer to request the new order explicitly.
- Chat quick replies, unread labels and Sent/Read status. Read markers reference an actual received message and use a server sequence, so later messages with the same timestamp stay unread. Only order participants can set/read these markers.

## Backend rollout

Migrations 014 (trust/retention), 015 (validation-metric exclusion) and 016 (hidden-review submission state) are deployed to the live Supabase project. Do not replay them. They preserve the old snapshot/command API and add authenticated seller-history and food-page RPCs, admin-only reported-content inspection, private tables with RLS, chat-read invalidation, and cleanup for new data on account deletion. New endpoints reject anonymous requests; private report notes have no direct student grants.

This release uses migrations 001–016. The combined 0.4.0 / Android build 3 APK was installed over 0.3.0 with `adb install -r`; package verification returned versionName 0.4.0, versionCode 3, and notification permission still granted. The user confirmed retained sign-in and working Saved food & sellers and My reports screens on 5 December 2026.

Queued candidate c51319fd was cancelled before building after live inspection exposed a hidden-review form regression. Migration 016 and the corrected screen were tested with all 47 tests passing and verified live. Final successful build: [046de141](https://expo.dev/accounts/jishnu_guha/projects/hostelbite/builds/046de141-c4a6-4d1f-a096-fc590c301680), version 0.4.0 / Android build 3. The CLI-supported `EAS_SKIP_AUTO_FINGERPRINT=1` skips optional fingerprint metadata, not compilation or app checks. No paid plan was enabled.

Local files: `artifacts/HostelBite.apk` and `artifacts/HostelBite-0.4.0.apk`, both 79,248,547 bytes. SHA-256: `7B03492D6BF8E304FA092241A110359DBADA39F2407BB9ED99FCC7D44A5EDD57`. The ZIP contains AndroidManifest.xml and classes.dex; both file copies have the same hash. The older 0.3.0 APK remains available as a backup.

## Verification

- Strict TypeScript, 47 tests and the Android bundle export pass after the first implementation. The export is a compilation check, not an Expo APK build or device installation.
- New SQL checks cover saved-item ownership/idempotency, seller/hostel boundaries, buyer edits, seller replies, hidden-review restrictions, report decision privacy and admin-only actions, and read-cursor ordering.
- New domain checks cover repeat orders with changed prices/stock/unpublished food, wrong buyer and closed shop, saved-item ownership and badge rounding thresholds.
- Mobile-width browser demo checks cover saving and persistence, seller following, seller profile, a purchase-to-pickup journey, unread/read chat, review submission/editing, repeat preparation into the bag, report submission, admin resolution and reporter-visible decisions without internal notes.
- Browser console recorded extension message-channel errors; no app rendering exception was observed in the tested paths. This is not native-device verification.
- Final fixes preserve loaded saved/seller page depth during background refresh, retry failed read acknowledgments on later refresh, and suppress acknowledgments when the app or browser tab is backgrounded. Read marker changes invalidate realtime data only when the cursor advances.
- A hidden review remains recorded as submitted for its buyer. The app explains that it is not visible rather than offering an unusable second-review form. The submission marker contains only the signed-in buyer's order IDs; hidden content remains absent. SQL checks and live browser verification pass.
- Live OAuth sign-in and account switching used the authorized student and administrator accounts, both already onboarded in KP-12. No profile or room changes were made. This was a sequential two-account browser test, not a simultaneous two-device test.
- Live acceptance passed photo selection/compression/upload/publication, discovery, saving/removal, following/unfollowing, seller history, request/accept/complete, chat in both directions, read status, buyer review/edit, seller reply, repeat preparation into a bag, listing/review reports, admin content inspection/hiding/resolution, and reporter-visible decisions without private notes.
- A previously uncertain action was safely reconciled before a different action; the UI required retry rather than silently executing both.
- The user sent “BACKGROUND READ TEST” from the physical phone and live delivery/read acknowledgment succeeded. Background suppression was inconclusive in this browser session: both inspected tabs reported visible. Verify the definitive background/foreground behavior on the updated Android app; do not count this as a passing background test.
- The definitive Android check passed on 0.4.0: while the user left the app in the background, the new browser-to-phone chat message was saved and the database returned read_on_phone=false. The user confirmed the notification arrived and opened the correct test-order conversation. The database then returned read_on_phone=true. This verifies native background suppression, push delivery, authorized tap navigation and foreground acknowledgment together.
- The user disabled Wi-Fi/mobile data, observed the connection-error path on Saved food & sellers, reconnected and retried. The screen recovered and sign-in remained intact.

## Acceptance fixture and cleanup

Listing `a7bae3cf-c7f1-40d1-8976-9ef65d580757` was explicitly labelled “TEST ONLY — Phase 2 acceptance”; the image and description stated that no real food, payment or pickup was involved. Order `6e22faf0-4111-4350-8b45-7eb95ad5b387` retains that labelled audit history and is marked `validation_only`, which students cannot set. It is excluded from completed-pickup, sales and reliability totals. The listing is unpublished and moderated, its test review is hidden, both reports are resolved, the original closed-shop state is restored, and the buyer’s test save/follow were removed. Hosted verification returned two messages, two participant read markers, and zero real sales/pickups after exclusion. Nothing was permanently deleted.

The test-only `acceptance_test_excluded` audit row was created by the release workflow's SQL cleanup with the fixture seller recorded in actor_id; it is not evidence of a student-initiated cleanup. An optional attempt to rewrite that attribution was rejected by automatic approval review because it could compromise audit integrity. The row was not changed; this note preserves the attribution limitation. Normal moderation commands record their authenticated actor and passed the authorization/audit checks. Subsequent background checks added explicitly labelled test messages to the same excluded order.

## Follow-up pilot checks

The core release checks above are complete. Broader native photo-picker/compression, TalkBack/large-font and process-kill acceptance remain pilot QA work; do not claim the browser photo test or automated retry tests cover those physical-device scenarios. Retained reviews/messages/reports still use pilot snapshot semantics. Paginate them and run authenticated hosted concurrency tests before broad campus rollout. Deleted/suspended/cross-hostel authorization is covered by SQL/domain checks, not destructive tests on real accounts.

The Word roadmap is `docs/HostelBite-Phases-2-3-4.docx`. Its native document structure was checked, but visual pagination could not be verified because the required document renderer is unavailable on this host.
