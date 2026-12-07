# HostelBite Phase 4 progress and acceptance

7 December 2026 · Phase 4.1 implemented locally on `sayan`. Phase 4 acceptance is open. See [the repository audit](PHASE_4_AUDIT.md) for the implementation order and baseline.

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
- Announcements, analytics, campus moderation, peak-load testing, support, the restore drill, and the revenue evaluation remain open. This slice includes no hosted load or Android-device acceptance results.
