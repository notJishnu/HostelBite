# HostelBite Phase 4 progress and acceptance

8 December 2026 · Phase 4.1 through 4.4 are implemented locally on `sayan`. Phase 4 acceptance is open. See [the repository audit](PHASE_4_AUDIT.md) for the implementation order and baseline.

## 4.1 Multi-hostel management

- Admins can stage a hostel with its official name and verified campus code, edit both fields, and explicitly activate or deactivate the hostel. The server validates and normalizes the code and rejects duplicate codes and names. Verification is the admin's confirmation of the official directory entry. Student membership remains self-declared.
- Migration `202612070018_hostel_lifecycle.sql` adds `campus_code`, `staged`, and an index for unique populated codes. It preserves existing hostel IDs, activity flags, memberships, and order snapshots. Existing active hostels retain their status. Add their verified codes before they need reactivation. No real KIIT hostel data is seeded.
- `hostelCreate`, `hostelEdit`, and `hostelStatus` use the existing authenticated and idempotent command boundary. The server records the actor, operation, target, and time. Older clients can still use the original `hostel` command on an empty directory. For an established directory, administrators use the updated staging flow.
- Pausing a hostel removes it from other students' onboarding choices and blocks new marketplace requests, availability reopening, listing publishing and buyer discovery. The checks cover legacy and current feeds and checkout, listing detail, saved food, seller trust, recommendation eligibility and new photo authorization. The app clears cached listing pages and bags when it observes a pause. Existing buyers and sellers can still read, finish or cancel their orders and use participant chat. Existing members can edit contact sharing during the pause. Seller shop settings are preserved, so reactivation restores discoverability for shops that are still open.
- The directory and lifecycle are also available in the isolated demo. The admin interface uses separate confirmation for activation and deactivation and reuses the existing staff authorization on the server.

## Local verification

- TypeScript and all 56 automated tests passed. The database suite applied migration 018 over existing hostel, profile and listing fixtures. It verified admin authorization, duplicate rejection, onboarding visibility, hostel isolation, paused legacy and current checkout, order completion and reactivation. The cancellation regression verified agreed price, quantity, hostel, pickup room, payment method, and private chat after the seller's current details changed. It also verified that only authorized participants can cancel and that stock is restored once. The client tests cover cache removal, notification routing, and recovery of staged hostel submissions after retry.
- The web export passed after the follow-up. The Android export passed on the initial 4.1 slice. Hosted and device acceptance remain open.
- The Playwright demo smoke test passed after the follow-up. It verified that paused sellers cannot start or edit listings and that a buyer can still open their order history. It also covered onboarding, purchase, chat, pickup, review, hostel staging and editing, activation, reactivation, and seller suspension.

## Modified files

| Area | Files |
| --- | --- |
| Database | `supabase/migrations/202612070018_hostel_lifecycle.sql` |
| Admin and marketplace screens | `mobile/src/screens/{HostelDirectory,Profile,Explore,Sell,Trust}.tsx` |
| State and command handling | `mobile/src/domain/marketplace.ts`, `mobile/src/state/Cart.tsx`, `mobile/src/state/mergeSnapshot.ts`, `mobile/src/services/pendingCommand.ts`, `mobile/src/navigation/notificationTarget.ts` |
| Tests | `mobile/tests/backend.test.mjs`, `mobile/tests/{marketplace,mergeSnapshot,notificationTarget,pendingCommand}.test.ts`, `mobile/scripts/preview-check.mjs` |
| Documentation | `docs/PHASE_4_AUDIT.md`, `docs/PHASE_4_COMPLETION_REPORT.md` |

The follow-up review adds seller control guards and regression coverage only. Migration 018 and the existing RPC signatures remain unchanged.

## Rollout and remaining acceptance

- Apply only migration 018 after confirming the hosted schema and the ledger state for 001–017. Deploy the database change before distributing a client with the new controls. Production Supabase, app distribution, and Android user data were untouched during this slice.
- Check the lifecycle on an isolated hosted environment with accounts in two hostels. Verify a live realtime pause, current authorized photo lookup, order/chat access, and reactivation. Previously issued signed photo URLs continue to follow their original expiry. Already-sent push messages cannot be recalled, and existing listing push jobs do not yet have a separate lifecycle cancellation mechanism. The app routes taps for paused listings to the inbox.
- Hosted load and Android-device acceptance remain open.

## 4.2 Hostel announcements

- Team Admin can create and edit drafts, publish, unpublish, archive and set a local expiry date. Team Admin shows drafts, active announcements, expired announcements and archives. Published content and expiry can be edited while active. Changing a published audience requires unpublishing first. Server revisions reject stale updates, and the existing audit table records management actions.
- Students open announcements from Inbox. The service uses current hostel membership and only returns active, published announcements aimed at that hostel. Opening the detail marks it read for that student. Drafts, internal identifiers such as creator, and archive history stay within authorized management views. Account exposes a separate, opt-in push preference. Account deletion clears personal announcement activity.
- Campus publishing has no default grant. A database owner can explicitly add a verified existing administrator to `private.announcement_campus_publishers` under the team's access process. Publish also requires the exact phrase `PUBLISH CAMPUS-WIDE`. No campus authorization was granted during development. The audience captures active hostels at publish time and is rechecked against current membership and activity on reads and notification delivery.
- Push reuses the current minute worker, notification table, per-device queue, leases, retry delays and receipts. A durable announcement/user marker prevents duplicate fan-out on worker retries, edits or republication. Immediately before sending, the worker rechecks publication, expiry, preference, hostel, device ownership and lease, and sends the expiry to Expo. The generic push contains no announcement text or title from the author. Order and chat notifications continue if announcement fan-out or preflight fails.

| Area | Changes |
| --- | --- |
| Database | `202612070019_hostel_announcements.sql` adds private announcement, audience, read/delivery-marker and capability tables, and an opt-in profile preference. Existing snapshot, push and marketplace API signatures are retained. |
| App | `mobile/App.tsx`, `mobile/src/screens/{Announcements,Inbox,Account,Profile}.tsx`, `mobile/src/services/announcements.ts`, `mobile/src/navigation/NotificationBridge.tsx`, `mobile/src/navigation/{types,notificationTarget}.ts` |
| Worker | `supabase/functions/push-dispatch/index.ts` |
| Tests | `mobile/tests/backend.test.mjs`, `mobile/tests/notificationTarget.test.ts` |
| Student/admin RPCs | `hb_announcements_v1`, `hb_announcement_v1`, `hb_announcement_preferences_v1`, `hb_manage_announcement_v1` |
| Service-only RPCs | `hb_enqueue_announcement_push_v1`, `hb_announcement_push_preflight_v1`. Existing `hb_claim_push` now skips ineligible announcement jobs. |

### Verification

- TypeScript and all 60 automated tests passed. New database tests cover draft and published edits, stale updates, admin and campus grants, single/multiple-hostel visibility, cross-hostel denial, read state, expiry, archive and audit history. Push tests cover default opt-out, opting out after a lease, deduplication, retry delay, invalidation on unpublish or expiry, and transport rows staying out of the ordinary inbox. Notification navigation tests reject malformed IDs and mismatched recipients.
- Android and web exports passed. The isolated browser smoke test passed for the existing marketplace and hostel management flows. Hosted announcement UI acceptance is pending.
- A local worker check with mocked Supabase and Expo verified final eligibility filtering, provider expiry, correct ticket-to-job mapping, continued order sends during announcement RPC failures, and leaving timed-out leases to retry. No real device was sent a push during testing.

### Rollout limits

- Deploy migration 019 after verifying migration 018 and the hosted ledger. Redeploy `push-dispatch` with the existing secrets and schedule. Complete a hosted two-hostel check and a real Android push test before enabling campus operations. Production deployment and campus grants were outside this implementation.
- Expo delivery remains at least once when a worker times out after remote acceptance. A bounded interval also remains between preflight and submission to Expo. A push already accepted by the provider cannot be recalled. In all cases, opening the link rechecks current eligibility on the server. Local tests do not establish campus-wide throughput or native delivery timing.
- Peak-load testing, support, restore drills and revenue evaluation remain open and require separate approval.

## 4.3 Admin analytics

- Team Admin now links to marketplace analytics with Kolkata date filters, hostel selection, KPI cards, daily trend charts and paged hostel comparisons. Support demand is unavailable until support tickets exist.
- Migration 020 captures future pickup timestamps, records report hostel scope, and aggregates activity through two admin-only Supabase RPCs. It preserves original order hostels, excludes validation orders, and masks nonzero hostel counts below five.
- All 63 automated tests passed, including the 24,000-order local SQL trial and marketplace/announcement regressions. See the [analytics report](PHASE_4_ANALYTICS_REPORT.md) for checks, measurements, deployment prerequisites, and historical coverage limits. Hosted and native acceptance remain open.

## 4.4 Campus-wide moderation

- Profile and Team Admin link to a paged moderation dashboard with report filtering, case detail, assignment, decision history, and internal notes. My reports remains the student view.
- Migration 021 limits delegated moderators to explicitly granted hostels. Team Admin manages grants, assigns moderators, and handles escalated cases and reports with unknown hostel scope. New decisions require reasons. Old student status codes and existing history are preserved.
- See the [moderation report](PHASE_4_MODERATION_REPORT.md) for local verification, API details, known limits, and remaining acceptance steps. Phase 4.5 remains pending explicit review and approval.
