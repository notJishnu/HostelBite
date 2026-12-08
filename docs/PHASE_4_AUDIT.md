# HostelBite Phase 4 repository audit

7 December 2026 · Branch `sayan` · Baseline `38efd34` · Working tree clean at audit start.

The repository has the marketplace and trust features needed for expansion. Start Phase 4 by defining and enforcing the hostel lifecycle across existing APIs before adding more hostels. The installed Android version was not independently checked during this audit. The source reports version 0.5.1, and `docs/PHASE3.md` records a 0.5.1 candidate with final native acceptance still pending.

## Existing architecture

| Area | Implementation and reuse |
| --- | --- |
| App | `mobile/App.tsx` wires Expo React Native screens and navigation. `src/state/Store.tsx` selects live or demo mode. Reuse the Admin, Reports, Account, and Order screen entry points, shared theme and controls, and paginated state hooks. |
| Authentication | `src/services/backend.ts` uses Supabase Google OAuth with PKCE and native secure session storage. `hb_bootstrap` verifies the Google identity and activates server-managed admin invitations. `private.admin_members` determines admin authority. |
| Marketplace | `src/domain/marketplace.ts` handles demo behavior. Live operations use Postgres RPCs with `auth.uid()`, server-side validation, and restricted grants. Tables in `private` have RLS and no direct student grants. `LiveStore.tsx` uses realtime invalidation, bounded pages, and persisted idempotency keys for ambiguous command responses. |
| Files and privacy | Listing photos use a private Storage bucket with signed reads and owner-checked uploads. Contacts are stored separately and phone sharing is opt-in. Messages and read markers are scoped to the order participants. The account deletion Edge Function redacts retained data through a database RPC and removes owned photos and the Auth account. |
| Notifications and operations | Preferences and tokens belong to profiles. `private.notify` writes inbox entries and preference-controlled push jobs. The scheduled `push-dispatch` Edge Function claims leased jobs, sends via Expo, settles tickets and receipts, and checks device ownership. Cron handles expiry, maintenance, dispatch, and health scans. `hb_changes` signals hostel revisions under a read policy. |
| Admin | `Profile.tsx` provides hostel creation, admin invitations, seller suspension, and health checks. `Trust.tsx` provides a report queue, decisions, private notes, and event history. Extend these tools rather than building a second admin stack. |

## Phase 1–3 baseline

- **Phase 1 and the core marketplace.** Google sign-in, hostel and room setup, listing and inventory tools, manually opened shops, one-seller bag, fixed request and pickup deadlines, atomic acceptance, direct payment, chat and push, network recovery, bounded discovery/history, and operational monitoring. Orders retain the hostel, pickup room, payment method, and line prices recorded at request time.
- **Phase 2.** Seller profiles, saved food and following, completed-pickup reviews, buyer edits and seller replies, report categories and decisions, private moderation notes, reliability evidence, repeat orders using current availability/prices, and explicit chat read state. The release documentation records Phase 2 device acceptance and separate broader pilot checks.
- **Phase 3.** Shared theme, revised food cards and filter sheet, two-step onboarding, photo guidance, and explainable same-hostel recommendations. The recommendation RPC excludes hidden/unavailable listings and validation purchases. Phase 3 is implemented in source. Final native acceptance remains a separate release gate in the repo documentation.

## Database relationships

| Records | Relationship and rollout implications |
| --- | --- |
| Hostels and profiles | `profiles.hostel_id` references `hostels.id`. `hostels` already has a stable text ID, a case-insensitive unique name, and `active`. Preserve IDs on rename or deactivation. Contacts, devices, and staff authority are linked to profiles. |
| Listings and orders | Listings tie seller and hostel together. Orders reference buyer, seller, and original hostel. Lines reference their order and listing while carrying name, price, and quantity snapshots. Existing orders must stay readable to their participants after directory changes. |
| Retention | Favorites join buyers to listings, follows join buyers to sellers, reviews are keyed by completed order, messages belong to orders, and chat read cursors belong to a participant and order. |
| Reports and audit | A report references its reporter and either a listing or review. `report_events` records status, actor, note, and time. `audit_events` records broader privileged actions. Reports lack a stored hostel at submission. A listing can later move, so moderation filters need a historical scope and an explicit legacy backfill rule. |
| Operations | Notifications belong to a profile and link to leased push jobs. Command receipts are keyed by actor and request ID. Realtime revisions are keyed by hostel. Diagnostic and alert records support service health. |

## API inventory

The app calls Supabase RPCs and Edge Functions directly. There is no separate REST server in this repository.

| Boundary | Current entry points |
| --- | --- |
| Session and mutations | `hb_bootstrap`, `hb_command_v2`, and legacy `hb_command` (still used for device registration/removal). Commands include profile, listing, order lifecycle, chat, review, following/saving, preferences, notification read, reports, moderation, and admin actions. |
| Marketplace reads | `hb_snapshot_v2`, `hb_page_v2`, `hb_detail_v1`, `hb_seller_summary_v1`, `hb_seller_trust_v1`, `hb_retention_food_v1`, `hb_report_detail_v1`, and `hb_recommendations_v1`. Compatibility `hb_snapshot` and `hb_page_v1` also exist. Renamed snapshot helpers are internal. |
| Diagnostics | `hb_report_fault_v1`, admin `hb_health_v1` and `hb_monitor_v1`, plus scheduled health scans. |
| Background and account | `hb_expire_orders`, `hb_claim_push`, `hb_finish_push`, `hb_push_receipts`, `hb_finish_receipt`, `hb_close_account`, and Edge Functions `push-dispatch` and `delete-account`. Storage policies call `hb_can_read_photo` and `hb_can_upload_photo`; realtime authorization uses `hb_can_watch_hostel`. |

## Phase 4 gaps and implementation order

Each row is an independent change with its own review and tests. Start with a migration design and fixtures before changing the app.

| Order | Already available | Proposed work and files |
| --- | --- | --- |
| 1. Hostel management | Multiple hostel records, admin creation, active flag, case-insensitive names, and same-hostel checks. | Define staged, active, and inactive behavior with stable verified identifiers. Backfill the existing active directory without changing memberships. Add authorized edit and lifecycle operations in an additive migration after 017 and expose them in `Profile.tsx`. Exercise legacy and current reads/writes in `mobile/tests/backend.test.mjs`. Proposed deactivation behavior closes new discovery and purchases while permitting existing participants to finish or cancel their orders and use their order chat. |
| 2. Announcements | Inbox, preferences, notification queue, and admin authorization. | Add scoped records, history, expiry, archive/delete semantics, and moderation actions. Launch with one hostel as the default target. Require explicit confirmation and an authorized audience snapshot for campus publishing. Add a dedicated preference and check eligibility again before dispatch. Extend migrations, `push-dispatch`, and the inbox/settings and admin flows. |
| 3. Analytics | Order creation/acceptance fields, terminal statuses, report records, validation exclusion, seller summaries, and service health. | Add bounded, admin-only aggregate queries with hostel/date filters and trend buckets, then an admin dashboard. Define initial metrics by request cohort and document history limits. Add trustworthy timestamps prospectively for event-date pickups/expiry if needed. Support demand becomes available when tickets ship. Use fixed fixtures for date boundaries and totals. |
| 4. Campus moderation | Listing and review decisions, report status, event history, and private notes. | Extend Reports with a paged queue, stable hostel scope, category/status/date filters, assignment, escalation, and moderator activity. Add narrowly scoped staff grants and make event history append-only through the RPC boundary. Keep student status and private notes in separately authorized responses. |
| 5. Peak load | Local stock conflict/expiry/idempotency tests, bounded feed measurement, cron, and push leases. | Add an isolated PostgreSQL/Supabase load harness with authenticated independent sessions. Measure read/write latency, throughput, contention and errors. Exercise last-stock acceptance, contention against inventory edits, retry, delayed workers, and failed push. Record observed results and pilot traffic assumptions in `docs/`. |
| 6. Support | Optional email from Account, existing deletion flow, and notifications. | Add contextual entry points from Orders and Account, owner-visible tickets, staff assignment and responses, private notes, escalation, and event history. Add ticket aggregates to analytics and integrate ticket data into account closure. Document ownership, backup/restore drill, incidents, and deletion in `docs/`. |
| 7. Revenue evaluation | Direct seller payment. | Write `docs/PHASE_4_REVENUE_EVALUATION.md` comparing subscriptions, labeled promotion, and platform fees. Payment collection and spending require separate approval. |
| 8. Acceptance | Existing TypeScript, Node, PGlite, browser and Android verification paths. | Run the regression suite and negative authorization cases per slice. Record native, hosted concurrency, and restore evidence and limitations in `docs/PHASE_4_COMPLETION_REPORT.md` before expanding the pilot. |

## Security, migration, and capacity risks at baseline

- **Inactive hostels lack consistent enforcement.** Onboarding and recommendations check `hostels.active`. The main listing pages/details and core order creation rely on matching membership and listing availability without consistently checking activity. Check snapshot, direct detail, saved food, photos, realtime, push, and both versions of the command path before enabling deactivation. Reject stale bag submissions at checkout even when the UI still shows cached inventory.
- **Staff scope and campus data.** Admin snapshots can include broad profile, order, review, and report data. Some arrays still grow with activity. Moderator and support endpoints should return only the fields and hostels needed for their role. New admin screens should use bounded queries. Preserve participant-only chat and opt-in contact sharing.
- **Analytics cannot reconstruct all historical event dates.** Orders store request and acceptance times, but lack `completed_at` and an explicit expiry event timestamp. The `expired` status only covers pending requests, while pickup timeout cancels an accepted order. Keep these definitions distinct and label cohort-based trends. Use original order hostel, exclude `validation_only` orders, and define repeat pickups using earlier qualifying purchases outside the chosen date window when applicable.
- **Delivery is at least once.** The existing push path checks device reassignment, but announcement jobs also need to respect expiry, archive, hostel membership changes, and preference changes. Build retriable fan-out and avoid putting private notes or sensitive data in push payloads.
- **Shared write locks may limit throughput.** Marketplace commands and expiry use a global transaction advisory lock. Realtime writes also touch a hostel revision row. Measure lock wait and queue/worker recovery before changing these protections. Local sequential tests cannot demonstrate multi-connection correctness or capacity.
- **Compatibility and rollback.** Add versioned migrations after 017, preserve old mobile payloads and entry points, and retain `com.hostelbite.app` identity and secure storage keys. Audit the hosted migration ledger before any CLI push because dashboard SQL did not populate it. Do not replay the initial bundle or claim backup coverage until the team documents and tests restoration of database, Auth coordination, and photo objects.

## Baseline verification and approval boundary

- `npm run typecheck` passed on Node 24.13.0.
- `npm run test:all` passed all 50 tests. The local suite covers same-hostel denial, separate chat/report visibility, idempotency, stock conflicts, expiry, push leases, account closure, and bounded responses. PGlite uses simulated Auth and Storage and does not measure hosted connection pressure, cron delivery, or real Android behavior.
- This baseline used the checked-out source and existing release evidence. No production schema, users, notifications, or device state were changed.

## Approved Phase 4.1 implementation

- The hostel lifecycle is implemented locally on `sayan`. Migration 018 adds staged records, verified campus codes, admin-only editing and status changes, and audit events. Existing hostel IDs, members, orders, and chat records are retained.
- The server applies the active-hostel rule to the legacy and current purchasing paths and marketplace reads. The app applies it to discovery, seller listing controls, and the bag. Previously placed orders continue under their original participant, deadline, price, pickup, and stock rules.
- TypeScript, 56 automated tests, and the browser demo passed for this slice. The [implementation report](PHASE_4_COMPLETION_REPORT.md) lists the changed files, API behavior, regression evidence, and remaining rollout checks. Phase 4.1 was reviewed and approved for progression to announcements.

## Phase 4.2 notification audit and implementation

- Before implementation, `private.notify` stored ordinary inbox messages and queued per-device pushes. The scheduled `push-dispatch` Edge Function used `hb_claim_push`, `hb_finish_push`, and the receipt RPCs to lease jobs, back off on failures, and reject tokens reassigned to a different account. Existing preferences distinguished order, chat and listing alerts. There was no announcement entity, audience membership rule, or publication check at dispatch.
- Announcements now use private records and the authenticated Supabase RPC boundary. A student must have an active hostel in the explicit audience at the time of the read. Hostel-targeted drafts can select multiple active hostels. Campus publication requires a separate database-admin grant plus typed confirmation, and captures the active hostel set at publication. Former, staged, and inactive hostels receive no access through that set while inactive.
- The existing scheduled worker now queues generic announcement notifications for opted-in recipients in bounded batches and rechecks their eligibility before sending. Lifecycle and preference updates are independent of provider delivery. Existing order, chat and listing jobs continue through the same queue and retry rules.
- The [implementation report](PHASE_4_COMPLETION_REPORT.md) records the migration, screens, APIs, verification and deployment limits. Analytics and other Phase 4 modules remain outside this slice....

## Phase 4.3 analytics

- The [approved analytics audit](PHASE_4_ANALYTICS_AUDIT.md) defines source records, Kolkata time boundaries, historical gaps, and the admin authorization boundary.
- Migration 020 captures pickup times prospectively and snapshots report hostel scope. Team Admin reads PostgreSQL aggregates through two new admin-only RPCs. Hostel views mask nonzero counts below five. See the [analytics report](PHASE_4_ANALYTICS_REPORT.md) for local verification and performance evidence.

## Phase 4.4 campus-wide moderation

- The [approved moderation audit](PHASE_4_MODERATION_AUDIT.md) records the legacy report and permission model, the Phase 4.4 role policy, and the historical gaps.
- Migration 021 adds hostel-scoped moderator grants, report assignments, priorities, escalation, and append-only history. New RPCs return the filtered queue and scoped case data. Team Admin retains campus access. Student reports retain the original payload and status conventions. See the [moderation report](PHASE_4_MODERATION_REPORT.md) for implementation details and local evidence.
