# Phase 2 — trust and retention

Updated 4 December 2026. Phase 2 implementation and core live two-account acceptance are complete. The combined Android release is being prepared; native installation and device smoke checks are not yet complete.

## Implemented

- Seller profile route with hostel/room, availability, payment options, followed status, paged food, completed-pickup totals, rating distribution and review sorting.
- Saved food and followed sellers in one destination, with separate tabs. Saved food has explicit set/remove commands, account ownership and hostel-change cleanup.
- Completed-purchase reviews with buyer edits, seller replies, edit labels and review reporting. Hidden reviews cannot be edited or replied to. Product screens show three reviews and link to the full seller profile.
- Categorized listing/review reports, duplicate-open-report prevention, a submission rate limit, open/under-review/closed statuses, reporter-visible decisions, private admin notes and audit events. The existing admin screen links into the new queue.
- Transparent evidence badges: Established seller requires 10 completed pickups; Well reviewed requires at least 5 visible reviews with an unrounded average of at least 4.5. Badges do not certify food safety. Counts come from server history, not the loaded order page.
- Repeat-order preparation checks current listing details, stock, price, seller and hostel. It explains omitted items, reduced quantities and price changes, refuses to overwrite a nonempty bag and requires the buyer to request the new order explicitly.
- Chat quick replies, unread labels and Sent/Read status. Read markers reference an actual received message and use a server sequence, so later messages with the same timestamp stay unread. Only order participants can set/read these markers.

## Backend rollout

Migrations 014 (trust/retention) and 015 (validation-metric exclusion) are deployed to the live Supabase project. Do not replay them. They preserve the old snapshot/command API and add authenticated seller-history and food-page RPCs, admin-only reported-content inspection, private tables with RLS, chat-read invalidation, and cleanup for new data on account deletion. New endpoints reject anonymous requests; private report notes have no direct student grants.

The new screens require migration 014. The phone remains on 0.3.0 until the combined 0.4.0 / Android build 3 APK is installed. APK work starts after implementation and core live acceptance, as requested by the user.

Release build: [c51319fd](https://expo.dev/accounts/jishnu_guha/projects/hostelbite/builds/c51319fd-73b3-41e2-83ba-7c7006808d0f). The first submission stalled after uploading during Expo maintenance and was stopped after verifying no remote build existed. A single retry succeeded, using the CLI-supported `EAS_SKIP_AUTO_FINGERPRINT=1`; this skips optional fingerprint metadata, not compilation or app checks. No paid plan was enabled. The realme RMX3842 is connected for the update.

## Verification

- Strict TypeScript, 47 tests and the Android bundle export pass after the first implementation. The export is a compilation check, not an Expo APK build or device installation.
- New SQL checks cover saved-item ownership/idempotency, seller/hostel boundaries, buyer edits, seller replies, hidden-review restrictions, report decision privacy and admin-only actions, and read-cursor ordering.
- New domain checks cover repeat orders with changed prices/stock/unpublished food, wrong buyer and closed shop, saved-item ownership and badge rounding thresholds.
- Mobile-width browser demo checks cover saving and persistence, seller following, seller profile, a purchase-to-pickup journey, unread/read chat, review submission/editing, repeat preparation into the bag, report submission, admin resolution and reporter-visible decisions without internal notes.
- Browser console recorded extension message-channel errors; no app rendering exception was observed in the tested paths. This is not native-device verification.
- Final fixes preserve loaded saved/seller page depth during background refresh, retry failed read acknowledgments on later refresh, and suppress acknowledgments when the app or browser tab is backgrounded. Read marker changes invalidate realtime data only when the cursor advances.
- Live OAuth sign-in and account switching used the authorized student and administrator accounts, both already onboarded in KP-12. No profile or room changes were made. This was a sequential two-account browser test, not a simultaneous two-device test.
- Live acceptance passed photo selection/compression/upload/publication, discovery, saving/removal, following/unfollowing, seller history, request/accept/complete, chat in both directions, read status, buyer review/edit, seller reply, repeat preparation into a bag, listing/review reports, admin content inspection/hiding/resolution, and reporter-visible decisions without private notes.
- A previously uncertain action was safely reconciled before a different action; the UI required retry rather than silently executing both.

## Acceptance fixture and cleanup

Listing `a7bae3cf-c7f1-40d1-8976-9ef65d580757` was explicitly labelled “TEST ONLY — Phase 2 acceptance”; the image and description stated that no real food, payment or pickup was involved. Order `6e22faf0-4111-4350-8b45-7eb95ad5b387` retains that labelled audit history and is marked `validation_only`, which students cannot set. It is excluded from completed-pickup, sales and reliability totals. The listing is unpublished and moderated, its test review is hidden, both reports are resolved, the original closed-shop state is restored, and the buyer’s test save/follow were removed. Hosted verification returned two messages, two participant read markers, and zero real sales/pickups after exclusion. Nothing was permanently deleted.

## Still required before Phase 2 release

1. Finish the combined 0.4.0 APK build, install it with data preserved, and verify the installed version and session.
2. Run native smoke checks for navigation, notifications, background/foreground chat, photo picker and weak-network recovery. TalkBack/large-font and process-kill checks remain pilot acceptance gates; do not claim browser testing covers them.
3. Retained reviews/messages/reports still use pilot snapshot semantics. Paginate them and run authenticated hosted concurrency tests before broad campus rollout. Deleted/suspended/cross-hostel authorization is covered by SQL/domain checks, not destructive tests on real accounts.

The Word roadmap is `docs/HostelBite-Phases-2-3-4.docx`. Its native document structure was checked, but visual pagination could not be verified because the required document renderer is unavailable on this host.
