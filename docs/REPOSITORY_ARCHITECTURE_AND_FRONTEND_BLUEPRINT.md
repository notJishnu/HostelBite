# HostelBite repository architecture and frontend integration blueprint

## Scope and evidence

Read-only source analysis on branch `sayan`, candidate 4b2bcd1fe6b35f313d8097ef0d91f912d0d84703. The working tree was clean before this analysis. This document is the only addition; no application, migration, dependency or configuration changes were made. No tests or hosted calls were executed for this analysis. Historical test results below are documentary evidence, not newly executed results. Source implementation does not establish hosted deployment parity.

## Architecture and technology

This repository already contains a substantial frontend, rather than an unfinished UI waiting for a conventional REST backend. Reuse the existing screens and service contracts before replacing interfaces.

- `mobile/`: Expo 58, React 19.3, React Native 0.88.1, TypeScript 6, React Navigation 7, React Native Web, Nunito Sans/Feather, light/dark theme. Exact dependency ranges are in `mobile/package.json`; `package-lock.json` is the installation authority.
- `mobile/App.tsx`: providers, authentication/onboarding gates and navigation. `src/screens/` implements marketplace, seller, account and administrative screens. `src/components/` and theme modules provide shared presentation.
- `src/state/Store.tsx`: demo/live selection; `LiveStore.tsx`: authenticated state, initial bootstrap, refresh, pagination, detail hydration, mutations and realtime invalidation. `src/domain/marketplace.ts`: shared entities, command types and demo marketplace behavior.
- `src/services/`: Supabase client, RPC adapters, notification handling, networking, secure storage and crash reporting.
- `supabase/migrations/`: PostgreSQL schema, authorization, business commands, read models, workers and operational functions. No Express/Nest controller server exists. The database functions are the authoritative backend service layer.
- `supabase/functions/`: Deno Edge handlers for push dispatch and account deletion. Supabase supplies Auth, PostgreSQL, Storage, PostgREST and Realtime.
- `mobile/tests/`, `mobile/scripts/`, `.github/workflows/`: unit/database/harness/browser/operational verification and CI. `docs/`: specifications, audit history, local evidence and release gates. Complete tracked file inventory appears below.

## Backend execution flow

1. Live configuration creates the Supabase client; demo mode uses local domain state. Google OAuth uses PKCE and web/native redirect handling.
2. Authenticated bootstrap checks identity and builds an authorized, bounded marketplace snapshot. Hostel membership/onboarding determines usable marketplace context.
3. Reads use snapshot, page, detail and feature-specific RPCs. Photo object paths are hydrated into signed private-storage URLs.
4. Mutations flow through the live store and `hb_command_v2(command, request_id)`. PostgreSQL authenticates, acquires marketplace serialization locks, processes expiry, checks replay receipts, dispatches the command and returns authorized state atomically. Feature RPCs have their own authorization and revision guards.
5. `hb_changes` realtime notifications invalidate state; foreground polling provides refresh fallback. Push jobs are separate durable work, dispatched through the Edge worker/provider routes.

API transport is `POST /rest/v1/rpc/<function>` with publishable-key and authenticated session headers managed by Supabase JS. Auth uses Supabase Auth endpoints; photos use Storage APIs. Edge routes are `/functions/v1/push-dispatch` and `/functions/v1/delete-account`. There are no separate REST controllers or Express middleware to integrate. SQL helper functions, grants and row policies enforce authorization; client route hiding is only presentation.

## Data model and relationships

Auth users underpin private profiles/people. Hostels relate to profiles, listings and immutable order hostel attribution. Listings belong to sellers; orders belong to buyer and seller, contain order-item listing/quantity/price snapshots, and have messages/reviews/reports tied to authorized participants or targets. Follows/favorites support discovery. Device registrations, notifications and push work support delivery. Admin membership/invitations and explicit moderator-hostel assignments support elevated permissions. Announcements have hostel targets and read tracking. Moderation has assignments, append-only decisions/notes and audit activity. Support tickets reference orders and have event history; membership checks reference user/hostel and review revisions. Food fields extend listings.

The schema appendix includes original table definitions, constraints and foreign keys. Later migrations alter those definitions; read the ordered migration inventory alongside them. Migration SQL, rather than the TypeScript demo model, is authoritative for persisted relationships.

## Authentication, roles and permissions

- Google OAuth with confirmed identity; native session storage uses SecureStore, web uses sessionStorage. Refresh/session changes are handled in the live store; switching accounts clears cached user data and stale async results are rejected.
- Student accounts can buy and sell. Seller capabilities/suspension affect selling, while permitted buyer operations remain available. Same-hostel authorization is checked server-side.
- Team Admins have campus-wide administration. Hostel Moderators require explicit hostel grants; revoked grants are checked on calls. Only Team Admins assign/reassign moderators and manage escalated cases. Unattributable reports are admin-only.
- Campus announcement publishing has its own grant. Support staff/admin scopes are checked server-side. Membership verification is not self-service approval.
- Private tables are not a student data API. Security-definer functions use constrained search paths and explicit checks. Internal moderation notes/history are available through authorized staff RPCs, never student snapshots.
- Chat is order-participant-only. Never infer permissions from the locally displayed admin flag, supplied user ID or route availability.

## Business rules and completion status

| Module | Local implementation | Integration implications |
|---|---|---|
| Discovery, seller pages, search, saved/followed items | Implemented, paged reads and recommendations | Preserve server sorting/cursors and hostel scope |
| Listings and stock | Implemented, photos and seller availability | Prices are integer paise; image upload is private, size/type constrained |
| Checkout | Implemented, one seller per cart, agreed price snapshots | Preserve expected prices and pickup details; do not reserve stock in UI |
| Acceptance and pickup | Implemented | Pending request lifetime 15 minutes; atomic stock reservation on acceptance; pickup lifetime 30 minutes |
| Expiry/cancellation | Implemented | Pending expires; accepted timeout cancels and restores stock exactly once; completed stock stays consumed |
| Deadline correctness | Local migration 022 implemented/tested historically | Decision clock sampled after lock acquisition; hosted definition remains unverified |
| Reviews/chat/reports | Implemented | Participant restrictions and existing history must survive UI changes |
| Hostels/announcements | Implemented | Active/inactive lifecycle, scoped publishing, revisions and targeting |
| Analytics/moderation | Implemented | IST day boundaries, historical coverage, small-count suppression; staff scoping/revisions |
| Support | Implemented by 023 | Order-linked tickets and staff metrics exist; analytics overview still exposes support as null |
| Membership/food | Implemented by 024/025 | Membership revision guards and listing quantity/best-before metadata |
| Payments | Direct Cash/UPI agreement only | No payment-gateway checkout, capture, refund or webhook implementation |
| Operational readiness | Incomplete/unverified | Hosted parity, endurance, recovery, monitoring and current native acceptance remain open |

Migration 022 uses wall-clock decision semantics after serialization, not an unconditional replacement of all transaction timestamps. Commands have idempotency receipts: an uncertain response must be retried with the same operation ID and identical payload. Do not generate a new ID simply because the first request timed out.

## Frontend screen-to-backend blueprint

All listed routes already have local UI implementations. This is an integration and refinement map, not a proposal to rebuild them.

| Screen/flow | Backend contract | Key states/dependencies |
|---|---|---|
| Welcome/Auth | Supabase Google OAuth; bootstrap | Unconfigured, cancelled OAuth, session restoration, verified identity |
| Onboarding/Profile/Account | Bootstrap/snapshot; profile/hostel/preferences commands; delete-account Edge route | Active hostel selection, save validation, deletion partial failure |
| Explore | hb_snapshot_v2, hb_page_v2, hb_recommendations_v1, hb_detail_v1 | Initial skeleton, query empty, pagination, stale refresh |
| Product | hb_detail_v1; hb_food_info_v1; favorite/report via hb_command_v2 | Unavailable listing, signed photo failure, food metadata |
| Seller/Saved | hb_retention_food_v1, hb_seller_trust_v1; follow/favorite via hb_command_v2 | Inactive seller, no saved items, pagination |
| Cart | Request command via command v2 | Single seller, expected prices, stock/price conflict, uncertain submission |
| Orders/Order | hb_page_v2/hb_detail_v1; accept/complete/cancel/message/review via hb_command_v2 | Status-specific actions, server deadlines, participant chat, stale transition |
| Sell/EditListing | Listing/stock/availability commands; Storage upload; food save | Seller restrictions, upload failure, stock validation, best-before validation |
| Inbox | Notifications/read commands; push-device registration | Permission denied, empty, route target unavailable |
| Announcements/Announcement | hb_announcements_v1, hb_announcement_v1, hb_announcement_preferences_v1 | Cursor paging, read status, expired/archived access |
| AdminAnnouncements | Admin list and announcement management RPC | Revision conflict, targeting scope, confirmation |
| AdminAnalytics | hb_admin_analytics_v1; hb_admin_analytics_hostels_v1 | Date/hostel filters, suppressed counts, incomplete history, paged comparison |
| Reports/Admin | Existing report/admin read models and legacy-compatible commands | Student-visible status versus private staff content |
| ModerationQueue | hb_moderation_access_v1; hb_moderation_queue_v1 | Role/scoped filters, priority/status sorting, cursor |
| ModerationCase | Detail/history/action RPCs | Required decision reason, revision conflict, escalation, private-note isolation |
| ModerationRoles | Staff/grant/assignment RPCs | Admin-only changes; revoked permissions take effect on next call |
| Support/SupportCase | hb_support_v1 action/payload | Order-linked create/list/detail/reply/status/assign; revision conflict |
| Membership | hb_membership_v1 action/payload | Request/status and admin queue/decide with exact review revision |
| FoodInformation inline component | hb_food_info_v1 action/payload | Correct read payload is nested `{id}`, not `{listingId}` |

The RPC catalog below supplies exact SQL argument names and source locations for every public declaration. Feature service modules are the preferred UI adapters; do not manually invent endpoint names from screen names.

## Request/response contracts

`hb_command_v2`: `{command: <Command>, request_id: <UUID>}` returns `{ok:true,state:<Marketplace>}` or `{ok:false,error:<business error>}`. `Command` is a discriminated union in `src/domain/marketplace.ts`; use its exact fields. Operations include request, accept, complete, cancel, listing, stock, availability, profile, hostel, favorite, follow, review, message, report, preferences, notifications/device, and admin actions. Snapshot entities include people, hostels, listings, orders, reviews, messages, reports, notifications and page cursors; visibility depends on caller.

Announcements list accepts `admin_view`, `before_at`, `before_id`; returns `{items,next:{at,id}|null,canPublishCampus}`. Detail takes `announcement_id`. Management includes action, ID, expected_revision and fields title/body/scope/hostel_ids/expires_at/confirmation as appropriate. Use the exact adapter in `services/announcements.ts`.

Analytics accepts required `preset` (today/7d/30d/90d/custom), `start_day`, `end_day`, optional `hostel_id`; overview includes zone/startDay/endDay/asOf/pickupSince/totals/trends. Totals include requests/accepted/expired/completed/repeated/reports/activeHostels/activeSellers/registered and support:null. Comparison returns hostel rows and nextCursor. Null/suppressed values must remain unavailable, never rendered as zero.

Moderation queue accepts hostel/status/category/target/priority/assignment/date filters, sort and cursor; returns rows/nextCursor. Access returns allowed plus admin/userId/hostels when authorized. Mutation includes report_id/action/request_id/expected_revision and applicable value/reason/response. See `services/moderation.ts` for exact DTOs and the SQL catalog for transport names.

Support uses `{action,payload}`. Create payload contains id/orderId/text. Ticket shape is `{id,order_id,status,assigned_id,revision,created_at,updated_at}`. Detail returns `{ticket,messages,staff,admin}`; message shape `{id,kind,body,mine,created_at}`. Reply/status/assign use revision and a stable key. Statuses include open/waiting/resolved/escalated. Do not blindly camel-case these snake-case results.

Membership uses `{action,payload}`: state/request, admin queue and decide. A decision supplies userId, hostelId, **exact** expectedUpdatedAt from queue, status verified/rejected/revoked and reason. Changed hostel or newer review invalidates a stale decision. Food read is `{action:'read',payload:{id:<listing UUID>}}`; save carries id/quantity/unit/bestBefore. Food response includes quantity/unit/bestBefore/membershipVerified; units g/ml/units and best-before YYYY-MM-DD.

Marketplace dates commonly use numeric milliseconds while feature services use ISO strings and analytics uses calendar dates. Preserve each DTO; centralize formatting without changing wire semantics. All contract assertions in generic service casts are compile-time conveniences, not runtime schema validation.

## Sessions, errors, loading and realtime

Use existing Store/LiveStore hooks and service wrappers. Do not create a second Supabase client or parallel token store. Distinguish session-expired/auth errors, forbidden scope, stale revision, validation/stock/deadline rejection, networking timeout and unavailable endpoint. Reauthenticate when appropriate; refresh stale records before retrying a revised decision. Preserve idempotency keys for uncertain marketplace results; do not allow a conflicting new action before reconciliation.

Each screen needs initial loading, empty scoped data, pagination loading, non-destructive refresh errors, recoverable transport failure and disabled mutation controls. Keep existing data while refreshing. Explain suppressed analytics and incomplete historical coverage; do not substitute fabricated charts. Missing hosted RPCs need a service-unavailable state, not a demo-data fallback in live mode.

Realtime currently invalidates via hostel `hb_changes` updates and refreshes authorized RPC state; foreground polling is 30 seconds. It is not direct unrestricted message-table streaming. Chat/notification/announcement views should reconcile server state and avoid duplicate optimistic messages. Unsubscribe and clear user caches on account change.

## Setup and third-party dependencies

Install with `npm ci` in `mobile`, using the repository Node/lockfile expectations. Copy the documented env example and choose demo versus live explicitly. `npm start`, `npm run web` and `npm run android` invoke Expo. Native push/sign-in acceptance requires appropriate native build/device configuration. Do not use service-role keys in the app.

Public client configuration includes EXPO_PUBLIC_APP_MODE, EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, EXPO_PUBLIC_SUPPORT_EMAIL, EXPO_PUBLIC_EAS_PROJECT_ID, EXPO_PUBLIC_SENTRY_DSN and EXPO_PUBLIC_RELEASE_ENVIRONMENT. Native/build setup additionally references EAS profiles, HB_STAGING_PROJECT_REF, GOOGLE_SERVICES_JSON and Sentry build credentials. Edge/operations secrets belong only in server/CI contexts. Exact variable-name inventory below includes optional tooling variables; it is not a list of all required app inputs.

Integrations: Supabase Auth/PostgREST/PostgreSQL/Realtime/Storage; Google OAuth; Expo push and native notification registration; EAS builds; Sentry crash reporting; operational SMTP alerts; encrypted backup tooling. Sentry is configured for data minimization; actual native capture and symbols still require acceptance. Photo uploads accept JPEG/PNG/WebP up to 2MB under user-owned object paths, and reads use signed URLs. Account deletion orchestrates private closure, photo cleanup and Auth deletion with partial-failure handling.

Current frontend URL validation expects an HTTPS Supabase project hostname. A local PostgreSQL test database is not a drop-in live frontend API. Do not point local harnesses at a hosted project. Hosted initial SQL Editor history may not match CLI ledger: never blindly run db push or replay migrations.

## Tests, missing functionality and release boundaries

Existing tests cover domain marketplace, backend SQL via PGlite, state merging/idempotency, networking, recommendation/moderation, push-worker routing, staging, backup crypto/bundles, PostgreSQL independent-session deadline/membership races, offline deployment safety and browser fixtures. PGlite tests use auth/storage stubs; browser fixtures do not prove deployed networking. Independent PostgreSQL tests use disposable isolation safeguards.

Recorded Phase 6 evidence: 78 regular tests, 12 PostgreSQL regressions and 2 offline safeguards passed in earlier runs. No coverage percentage is established and no checks were rerun here. `test:all` does not automatically include all standalone safeguard/PostgreSQL suites. Relevant commands are `npm run typecheck`, `npm run test:all`, `npm run test:deadlines:postgres`, and `node --test tests/deploymentSafety.test.mjs` from mobile; inspect isolation prerequisites before running the PostgreSQL command.

Unresolved: hosted migrations 018–025, eight RPC parity failures from earlier HTTP probes, deployed 022 and 025 definitions, effective grants and schema exposure. HTTP 404/PGRST202 alone does not identify the cause. No new hosted evidence was collected. Two-hour endurance has not passed; production recovery/managed Auth and Storage restore, live monitoring/alert delivery, branch protection and final physical Android acceptance remain open. See Phase 6 authoritative gate matrix.

Actual gaps: analytics overview support demand remains null despite newer support functionality; some legacy snapshot collections can still grow and need measured scaling review; no gateway payments; service DTO casts lack comprehensive runtime validation. These observations do not authorize schema/API changes. Existing module completeness is local implementation completeness, not campus release readiness.

## Prioritized frontend roadmap

1. Establish a known demo/live development workflow and reuse theme/navigation/state. Agree with the backend owner on exact deployed candidate and collect owner verification before depending on newer hosted RPCs.
2. Validate the core student journey: OAuth, onboarding/hostel selection, Explore, Product, Seller, cart request, buyer/seller order lifecycle. Preserve prices, atomic commands, deadline display and uncertain-response reconciliation.
3. Refine seller listing/photo/food/stock flows, profile/account, saved/follows, reviews and participant chat. Add targeted UI tests for validation, stale data and permission errors.
4. Complete notifications/announcements/membership/support user journeys with paging, offline/error recovery and consistent DTO formatting. Keep analytics support unavailable until its contract is explicitly extended.
5. Refine staff interfaces with authoritative role access, scope filters, revisions, required reasons, private-note isolation and accessible data tables/charts. Never include staff-only payloads in student stores.
6. Perform device-specific layout, large-text, keyboard, lifecycle/sign-in/push/crash acceptance on the identified staging build; browser success is insufficient.
7. Close owner-led hosted parity, operational recovery/monitoring and valid endurance gates before release. Record build/commit/environment/evidence for each acceptance gate.

## Complete tracked repository file inventory

Generated from `git ls-files`; ignored dependencies, build artifacts, secrets and Git internals are intentionally excluded. Every tracked path is listed, which also describes nested folder structure without treating generated node_modules as project architecture.

```text
.github/workflows/checks.yml
.github/workflows/endurance.yml
.github/workflows/incident-monitor.yml
.gitignore
DESIGN.md
PRODUCT.md
README.md
docs/BACKEND.md
docs/BACKUP_BUNDLES.md
docs/HARDENING_REPORT.md
docs/HOSTED_SUPABASE_COMPARISON_RESULTS.md
docs/HOSTED_SUPABASE_OWNER_CHECKLIST.md
docs/HOSTED_SUPABASE_VERIFICATION.md
docs/HostelBite-Phases-2-3-4.docx
docs/LAUNCH_CHECK_2026-12-11.md
docs/LOCAL_LOAD_FOLLOWUP.md
docs/ORDER_DEADLINE_FIX.md
docs/PHASE1.md
docs/PHASE2.md
docs/PHASE3.md
docs/PHASE_1_LOCAL_READINESS_FOLLOWUP.md
docs/PHASE_2_REGRESSION_HARDENING.md
docs/PHASE_3_RELEASE_CANDIDATE_INTEGRITY_AUDIT.md
docs/PHASE_4_5A_DEADLINE_REMEDIATION_PLAN.md
docs/PHASE_4_ANALYTICS_AUDIT.md
docs/PHASE_4_ANALYTICS_REPORT.md
docs/PHASE_4_AUDIT.md
docs/PHASE_4_COMPLETION_REPORT.md
docs/PHASE_4_DEPLOYMENT_SAFETY.md
docs/PHASE_4_LOAD_TEST_AUDIT.md
docs/PHASE_4_LOAD_TEST_FINDINGS.md
docs/PHASE_4_LOAD_TEST_PLAN.md
docs/PHASE_4_LOAD_TEST_RESULTS.md
docs/PHASE_4_MODERATION_AUDIT.md
docs/PHASE_4_MODERATION_REPORT.md
docs/PHASE_5_HARNESS_INTEGRATION_VERIFICATION.md
docs/PHASE_6_ANDROID_ACCEPTANCE_CHECKLIST.md
docs/PHASE_6_ENDURANCE_AND_RECOVERY_PLAN.md
docs/PHASE_6_RELEASE_READINESS_MATRIX.md
docs/PHASE_7A_OWNER_HANDOVER.md
docs/RELEASE_OPERATIONS.md
docs/SETUP.md
docs/VALIDATION.md
docs/create_roadmap.py
docs/verify_roadmap.py
mobile/.env.example
mobile/.gitignore
mobile/.prettierignore
mobile/.prettierrc.json
mobile/App.tsx
mobile/LICENSE
mobile/app.config.ts
mobile/app.json
mobile/assets/android-icon-background.png
mobile/assets/android-icon-foreground.png
mobile/assets/android-icon-monochrome.png
mobile/assets/favicon.png
mobile/assets/icon.png
mobile/assets/splash-icon.png
mobile/eas.json
mobile/incident.env.example
mobile/index.ts
mobile/metro.config.cjs
mobile/package-lock.json
mobile/package.json
mobile/scripts/analytics-preview-check.mjs
mobile/scripts/backup-bundle.mjs
mobile/scripts/backup-crypto.mjs
mobile/scripts/incident-check.mjs
mobile/scripts/live-boundary-check.mjs
mobile/scripts/load-test.ps1
mobile/scripts/moderation-preview-check.mjs
mobile/scripts/operations-preview-check.mjs
mobile/scripts/preview-check.mjs
mobile/src/config.ts
mobile/src/domain/marketplace.ts
mobile/src/domain/moderation.ts
mobile/src/domain/recommendations.ts
mobile/src/domain/retention.ts
mobile/src/domain/seed.ts
mobile/src/navigation/NotificationBridge.tsx
mobile/src/navigation/notificationTarget.ts
mobile/src/navigation/types.ts
mobile/src/screens/Account.tsx
mobile/src/screens/AdminAnalytics.tsx
mobile/src/screens/Announcements.tsx
mobile/src/screens/Auth.tsx
mobile/src/screens/Explore.tsx
mobile/src/screens/HostelDirectory.tsx
mobile/src/screens/Inbox.tsx
mobile/src/screens/Membership.tsx
mobile/src/screens/Moderation.tsx
mobile/src/screens/NativeCrashTest.tsx
mobile/src/screens/Orders.tsx
mobile/src/screens/Profile.tsx
mobile/src/screens/Sell.tsx
mobile/src/screens/Support.tsx
mobile/src/screens/Trust.tsx
mobile/src/services/analytics.ts
mobile/src/services/announcements.ts
mobile/src/services/backend.ts
mobile/src/services/crashReporting.ts
mobile/src/services/diagnostics.ts
mobile/src/services/moderation.ts
mobile/src/services/network.ts
mobile/src/services/notifications.ts
mobile/src/services/pendingCommand.ts
mobile/src/services/secureStorage.ts
mobile/src/services/support.ts
mobile/src/state/Cart.tsx
mobile/src/state/LiveStore.tsx
mobile/src/state/Store.tsx
mobile/src/state/context.ts
mobile/src/state/mergeSnapshot.ts
mobile/src/state/useAppVisible.ts
mobile/src/state/useServerPage.ts
mobile/src/ui/BottomSheet.tsx
mobile/src/ui/FoodCard.tsx
mobile/src/ui/FoodInformation.tsx
mobile/src/ui/Recommendations.tsx
mobile/src/ui/RecoveryBoundary.tsx
mobile/src/ui/Trust.tsx
mobile/src/ui/components.tsx
mobile/src/ui/theme.ts
mobile/tests/backend.test.mjs
mobile/tests/backupBundle.test.mjs
mobile/tests/backupCrypto.test.mjs
mobile/tests/deploymentSafety.test.mjs
mobile/tests/incidentCheck.test.mjs
mobile/tests/load.postgres.test.mjs
mobile/tests/marketplace.test.ts
mobile/tests/mergeSnapshot.test.ts
mobile/tests/moderation.test.ts
mobile/tests/network.test.ts
mobile/tests/notificationTarget.test.ts
mobile/tests/orderDeadline.postgres.test.mjs
mobile/tests/pendingCommand.test.ts
mobile/tests/postgresIsolation.mjs
mobile/tests/pushWorker.test.mjs
mobile/tests/recommendations.test.ts
mobile/tests/retention.test.ts
mobile/tests/stagingConfig.test.ts
mobile/tsconfig.json
supabase/config.toml
supabase/configure-monitoring.sql
supabase/configure-push.sql
supabase/deploy-initial.sql
supabase/functions/delete-account/index.ts
supabase/functions/push-dispatch/index.ts
supabase/migrations/202612010001_core.sql
supabase/migrations/202612010002_commands.sql
supabase/migrations/202612010003_operations.sql
supabase/migrations/202612010004_schedule.sql
supabase/migrations/202612010005_realtime.sql
supabase/migrations/202612030006_pages_monitoring.sql
supabase/migrations/202612030007_bounded_snapshot.sql
supabase/migrations/202612030008_bounded_commands.sql
supabase/migrations/202612030009_detail.sql
supabase/migrations/202612040010_push_priority.sql
supabase/migrations/202612040011_operational_monitoring.sql
supabase/migrations/202612040012_sorted_pages.sql
supabase/migrations/202612040013_push_recipient.sql
supabase/migrations/202612040014_trust_retention.sql
supabase/migrations/202612040015_validation_metrics.sql
supabase/migrations/202612040016_review_submission_state.sql
supabase/migrations/202612050017_recommendations.sql
supabase/migrations/202612070018_hostel_lifecycle.sql
supabase/migrations/202612070019_hostel_announcements.sql
supabase/migrations/202612080020_admin_analytics.sql
supabase/migrations/202612080021_campus_moderation.sql
supabase/migrations/202612080022_order_deadline_clock.sql
supabase/migrations/202612080023_support.sql
supabase/migrations/202612080024_membership_food.sql
supabase/migrations/202612090025_membership_review_revision.sql
supabase/prepare-deployment.mjs
supabase/review-update.mjs
supabase/verify-phase3-recommendations.sql
supabase/verify-push.sql
```

## Public SQL function catalog

Latest create declaration per name; renamed compatibility aliases and private helpers must also be considered when tracing dispatch. Presence here does not imply student execute permission.

| Function | Arguments | Returns | Source |
|---|---|---|---|
| `hb_admin_analytics_hostels_v1` | `preset text, start_day date default null, end_day date default null, after_id text default null, page_size integer default 10` | `jsonb` | [202612080020_admin_analytics.sql](../supabase/migrations/202612080020_admin_analytics.sql#L179) |
| `hb_admin_analytics_v1` | `preset text, start_day date default null, end_day date default null, hostel_id text default null` | `jsonb` | [202612080020_admin_analytics.sql](../supabase/migrations/202612080020_admin_analytics.sql#L122) |
| `hb_announcement_preferences_v1` | `enabled boolean default null` | `boolean` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L107) |
| `hb_announcement_push_preflight_v1` | `jobs jsonb` | `jsonb` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L258) |
| `hb_announcement_v1` | `announcement_id uuid` | `jsonb` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L96) |
| `hb_announcements_v1` | `admin_view boolean default false, before_at timestamptz default null,before_id uuid default null` | `jsonb` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L73) |
| `hb_bootstrap` | `` | `void language plpgsql security definer set search_path='' as $$` | [202612010001_core.sql](../supabase/migrations/202612010001_core.sql#L146) |
| `hb_can_read_photo` | `object_name text` | `boolean language sql stable security definer set search_path='' as $$` | [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql#L260) |
| `hb_can_upload_photo` | `object_name text` | `boolean language sql stable security definer set search_path='' as $$` | [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql#L268) |
| `hb_can_watch_hostel` | `hid text` | `boolean language sql stable security definer set search_path='' as $$` | [202612010005_realtime.sql](../supabase/migrations/202612010005_realtime.sql#L6) |
| `hb_claim_push` | `batch_size integer default 50` | `jsonb` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L240) |
| `hb_close_account` | `` | `void language plpgsql security definer set search_path='' as $$` | [202612040014_trust_retention.sql](../supabase/migrations/202612040014_trust_retention.sql#L190) |
| `hb_command` | `command jsonb,request_id uuid` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612010002_commands.sql](../supabase/migrations/202612010002_commands.sql#L167) |
| `hb_command_v2` | `command jsonb,request_id uuid` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612040016_review_submission_state.sql](../supabase/migrations/202612040016_review_submission_state.sql#L13) |
| `hb_detail_v1` | `collection text, target_id text` | `jsonb` | [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql#L212) |
| `hb_enqueue_announcement_push_v1` | `` | `integer` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L195) |
| `hb_expire_orders` | `` | `integer language plpgsql security definer set search_path='' as $$` | [202612080022_order_deadline_clock.sql](../supabase/migrations/202612080022_order_deadline_clock.sql#L192) |
| `hb_finish_push` | `job_id bigint,lease uuid,ticket text default null,failure text default null` | `void language plpgsql security definer set search_path='' as $$` | [202612010003_operations.sql](../supabase/migrations/202612010003_operations.sql#L13) |
| `hb_finish_receipt` | `job_id bigint,failure text default null` | `void language plpgsql security definer set search_path='' as $$` | [202612010003_operations.sql](../supabase/migrations/202612010003_operations.sql#L26) |
| `hb_food_info_v1` | `action text,payload jsonb default '{}'` | `jsonb` | [202612080024_membership_food.sql](../supabase/migrations/202612080024_membership_food.sql#L63) |
| `hb_health_v1` | `` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612030006_pages_monitoring.sql](../supabase/migrations/202612030006_pages_monitoring.sql#L54) |
| `hb_manage_announcement_v1` | `announcement_id uuid, action text, expected_revision integer default null, title text default null, body text default null, expires_at timestamptz default null, scope text default null, hostel_ids text[] default null, confirmation text default null` | `jsonb` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L120) |
| `hb_membership_v1` | `action text,payload jsonb default '{}'` | `jsonb` | [202612090025_membership_review_revision.sql](../supabase/migrations/202612090025_membership_review_revision.sql#L3) |
| `hb_moderation_access_v1` | `` | `jsonb` | [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql#L99) |
| `hb_moderation_action_v1` | `report_id text, action text, request_id uuid, expected_revision integer, value text default null, reason text default null, response text default null` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql#L366) |
| `hb_moderation_detail_v1` | `report_id text` | `jsonb` | [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql#L174) |
| `hb_moderation_grant_v1` | `user_id uuid, hostel_id text, enabled boolean` | `void` | [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql#L264) |
| `hb_moderation_history_v1` | `report_id text, section text, after_cursor jsonb default null, page_size integer default 20` | `jsonb` | [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql#L195) |
| `hb_moderation_queue_v1` | `filters jsonb default '{}', sort_by text default 'newest', after_cursor jsonb default null, page_size integer default 20` | `jsonb` | [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql#L110) |
| `hb_moderation_staff_v1` | `report_id text default null, search_name text default '', after_id uuid default null, page_size integer default 15` | `jsonb` | [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql#L235) |
| `hb_monitor_v1` | `` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612040011_operational_monitoring.sql](../supabase/migrations/202612040011_operational_monitoring.sql#L65) |
| `hb_page_v1` | ` collection text, page_size integer default 20, cursor_time timestamptz default null, cursor_id text default null, search_text text default '', category_filter text default null, max_price integer default null, upi_only boolean default false ` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql#L113) |
| `hb_page_v2` | ` collection text, page_size integer default 20, cursor_time timestamptz default null, cursor_id text default null, search_text text default '', category_filter text default null, max_price integer default null, upi_only boolean default false, sort_by text default 'name', cursor_value text default null, order_role text default 'all' ` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql#L160) |
| `hb_push_receipts` | `` | `jsonb language sql security definer set search_path='' as $$` | [202612010003_operations.sql](../supabase/migrations/202612010003_operations.sql#L21) |
| `hb_recommendations_v1` | `` | `jsonb` | [202612050017_recommendations.sql](../supabase/migrations/202612050017_recommendations.sql#L3) |
| `hb_report_detail_v1` | `report_id text` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612040014_trust_retention.sql](../supabase/migrations/202612040014_trust_retention.sql#L166) |
| `hb_report_fault_v1` | `event_id uuid, fault_code text, app_version text, platform text` | `void language plpgsql security definer set search_path='' as $$` | [202612040011_operational_monitoring.sql](../supabase/migrations/202612040011_operational_monitoring.sql#L19) |
| `hb_retention_food_v1` | `seller_id uuid default null,saved_only boolean default false,after_id text default null` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql#L233) |
| `hb_seller_summary_v1` | `` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612040015_validation_metrics.sql](../supabase/migrations/202612040015_validation_metrics.sql#L15) |
| `hb_seller_trust_v1` | `seller_id uuid` | `jsonb language plpgsql security definer set search_path='' as $$` | [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql#L248) |
| `hb_snapshot` | `` | `jsonb language sql security definer set search_path='' as $$` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L286) |
| `hb_snapshot_v2` | `` | `jsonb language sql security definer set search_path='' as $$` | [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql#L289) |
| `hb_support_v1` | `action text, payload jsonb default '{}'` | `jsonb` | [202612080023_support.sql](../supabase/migrations/202612080023_support.sql#L37) |

## Table definitions and relationship evidence

Original CREATE TABLE statements, grouped by migration. Subsequent ALTER TABLE statements and policies remain authoritative; these are not flattened current-schema DDL.

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.hostels (
  id text primary key, name text not null check (length(name) between 2 and 60),
  active boolean not null default true
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.profiles (
  id uuid primary key, name text not null default '', hostel_id text references private.hostels,
  room text not null default '', open boolean not null default false,
  suspended boolean not null default false, payment text not null default 'Cash & UPI'
    check (payment in ('Cash','UPI','Cash & UPI')),
  share_phone boolean not null default false, onboarded boolean not null default false,
  order_alerts boolean not null default true, chat_alerts boolean not null default true,
  listing_alerts boolean not null default true, deleted_at timestamptz,
  created_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.contacts (user_id uuid primary key references private.profiles, phone text not null default '');
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.admin_members (user_id uuid primary key references private.profiles);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.admin_invites (email text primary key check(email = lower(email)), created_at timestamptz not null default now());
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.listings (
  id text primary key, seller_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels,
  name text not null check(length(name) between 2 and 80), description text not null default '' check(length(description)<=300),
  category text not null check(category in ('Snacks','Drinks','Instant food','Sweet treats')),
  price integer not null check(price between 1 and 100000), stock integer not null check(stock >= 0),
  photo text not null, published boolean not null default true, moderated boolean not null default false,
  created_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.orders (
  id text primary key, buyer_id uuid not null references private.profiles, seller_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels, room text not null, payment text not null,
  status text not null check(status in ('pending','accepted','completed','cancelled','expired')),
  created_at timestamptz not null default now(), accepted_at timestamptz, deadline timestamptz not null,
  reason text, check(buyer_id<>seller_id)
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.order_lines (
  order_id text not null references private.orders, listing_id text not null references private.listings,
  name text not null, price integer not null check(price>0), quantity integer not null check(quantity between 1 and 999),
  primary key(order_id,listing_id)
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.reviews (
  order_id text primary key references private.orders, buyer_id uuid not null references private.profiles,
  seller_id uuid not null references private.profiles, stars integer not null check(stars between 1 and 5),
  body text not null default '' check(length(body)<=500), hidden boolean not null default false,
  created_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.messages (
  id text primary key, order_id text not null references private.orders, sender_id uuid not null references private.profiles,
  body text not null check(length(body) between 1 and 1000), created_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.follows (
  buyer_id uuid not null references private.profiles, seller_id uuid not null references private.profiles,
  primary key(buyer_id,seller_id), check(buyer_id<>seller_id)
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.reports (
  id text primary key, reporter_id uuid not null references private.profiles, listing_id text not null references private.listings,
  reason text not null check(length(reason) between 3 and 500), resolved boolean not null default false,
  created_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.device_tokens (
  token text primary key, user_id uuid not null references private.profiles, updated_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references private.profiles,
  title text not null, body text not null, data jsonb not null default '{}', category text not null,
  read boolean not null default false, created_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.push_queue (
  id bigint generated always as identity primary key, notification_id uuid not null references private.notifications,
  token text not null, attempts integer not null default 0, available_at timestamptz not null default now(),
  lease_id uuid, lease_until timestamptz, ticket_id text, receipt_checked boolean not null default false,
  sent_at timestamptz, last_error text, unique(notification_id,token)
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.audit_events (
  id bigint generated always as identity primary key, actor_id uuid, action text not null,
  target text, created_at timestamptz not null default now()
);
```

Source: [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)

```sql
create table private.command_receipts (
  actor_id uuid not null, id uuid not null, command jsonb not null, created_at timestamptz not null default now(),
  primary key(actor_id,id)
);
```

Source: [202612010005_realtime.sql](../supabase/migrations/202612010005_realtime.sql)

```sql
create table public.hb_changes(hostel_id text primary key references private.hostels,revision bigint not null default 0);
```

Source: [202612040011_operational_monitoring.sql](../supabase/migrations/202612040011_operational_monitoring.sql)

```sql
create table private.client_faults (
  id uuid primary key, code text not null check(code in ('render_failed','refresh_failed','command_uncertain','photo_failed')),
  app_version text not null check(length(app_version)<=30), platform text not null check(platform in ('android','ios','web')),
  reporter_hash text not null, created_at timestamptz not null default now()
);
```

Source: [202612040011_operational_monitoring.sql](../supabase/migrations/202612040011_operational_monitoring.sql)

```sql
create table private.health_alerts (
  code text primary key, affected_count bigint not null default 0, active boolean not null default true,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(), notified_at timestamptz
);
```

Source: [202612040014_trust_retention.sql](../supabase/migrations/202612040014_trust_retention.sql)

```sql
create table private.favorites (
  user_id uuid not null references private.profiles, listing_id text not null references private.listings,
  created_at timestamptz not null default now(), primary key(user_id,listing_id)
);
```

Source: [202612040014_trust_retention.sql](../supabase/migrations/202612040014_trust_retention.sql)

```sql
create table private.chat_reads (
  user_id uuid not null references private.profiles, order_id text not null references private.orders,
  read_at timestamptz not null, last_message_seq bigint not null, primary key(user_id,order_id)
);
```

Source: [202612040014_trust_retention.sql](../supabase/migrations/202612040014_trust_retention.sql)

```sql
create table private.report_events (
  id bigint generated always as identity primary key, report_id text not null references private.reports,
  actor_id uuid not null, status text not null, note text not null default '', created_at timestamptz not null default now()
);
```

Source: [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql)

```sql
create table private.announcements (
  id uuid primary key, creator_id uuid not null references private.profiles,
  title text not null check(length(title) between 2 and 120),
  body text not null check(length(body) between 2 and 4000),
  scope text not null check(scope in ('hostels','campus')),
  state text not null default 'draft' check(state in ('draft','published','archived')),
  expires_at timestamptz not null, published_at timestamptz, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  revision integer not null default 1
);
```

Source: [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql)

```sql
create table private.announcement_targets (
  announcement_id uuid references private.announcements, hostel_id text references private.hostels,
  primary key(announcement_id,hostel_id)
);
```

Source: [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql)

```sql
create table private.announcement_campus_publishers (
  user_id uuid primary key references private.admin_members(user_id) on delete cascade
);
```

Source: [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql)

```sql
create table private.announcement_activity (
  announcement_id uuid references private.announcements, user_id uuid references private.profiles,
  read_at timestamptz, queued_at timestamptz, primary key(announcement_id,user_id)
);
```

Source: [202612080020_admin_analytics.sql](../supabase/migrations/202612080020_admin_analytics.sql)

```sql
create table private.analytics_coverage (
  singleton boolean primary key default true check (singleton),
  pickup_since timestamptz not null
);
```

Source: [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql)

```sql
create table private.moderator_hostels (
  user_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels,
  primary key (user_id,hostel_id)
);
```

Source: [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql)

```sql
create table private.moderation_events (
  id bigint generated always as identity primary key,
  report_id text not null references private.reports,
  actor_id uuid not null references private.profiles,
  kind text not null check (kind in ('assign','decision','note','priority','hide')),
  value text,
  reason text,
  response text,
  request_id uuid,
  request_payload jsonb,
  created_at timestamptz not null default clock_timestamp(),
  unique (actor_id,request_id)
);
```

Source: [202612080023_support.sql](../supabase/migrations/202612080023_support.sql)

```sql
create table private.support_tickets (
  id uuid primary key,
  order_id text not null references private.orders,
  reporter_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels,
  subject text not null check(length(subject) between 3 and 1000),
  status text not null default 'open' check(status in ('open','waiting','resolved','escalated')),
  assigned_id uuid references private.profiles,
  revision integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz
);
```

Source: [202612080023_support.sql](../supabase/migrations/202612080023_support.sql)

```sql
create table private.support_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references private.support_tickets,
  actor_id uuid not null references private.profiles,
  kind text not null,
  body text not null default '' check(length(body)<=1000),
  request_id uuid,
  request_payload jsonb,
  result jsonb,
  created_at timestamptz not null default clock_timestamp(),
  unique(actor_id,request_id)
);
```

Source: [202612080024_membership_food.sql](../supabase/migrations/202612080024_membership_food.sql)

```sql
create table private.membership_checks (
  user_id uuid primary key references private.profiles,
  hostel_id text not null references private.hostels,
  status text not null check(status in ('pending','verified','rejected','revoked')),
  reviewed_by uuid references private.profiles,
  reason text not null default '',
  updated_at timestamptz not null default clock_timestamp()
);
```

## Migration inventory

Apply-order inventory only; no execution or deployment instruction.

- [202612010001_core.sql](../supabase/migrations/202612010001_core.sql)
- [202612010002_commands.sql](../supabase/migrations/202612010002_commands.sql)
- [202612010003_operations.sql](../supabase/migrations/202612010003_operations.sql)
- [202612010004_schedule.sql](../supabase/migrations/202612010004_schedule.sql)
- [202612010005_realtime.sql](../supabase/migrations/202612010005_realtime.sql)
- [202612030006_pages_monitoring.sql](../supabase/migrations/202612030006_pages_monitoring.sql)
- [202612030007_bounded_snapshot.sql](../supabase/migrations/202612030007_bounded_snapshot.sql)
- [202612030008_bounded_commands.sql](../supabase/migrations/202612030008_bounded_commands.sql)
- [202612030009_detail.sql](../supabase/migrations/202612030009_detail.sql)
- [202612040010_push_priority.sql](../supabase/migrations/202612040010_push_priority.sql)
- [202612040011_operational_monitoring.sql](../supabase/migrations/202612040011_operational_monitoring.sql)
- [202612040012_sorted_pages.sql](../supabase/migrations/202612040012_sorted_pages.sql)
- [202612040013_push_recipient.sql](../supabase/migrations/202612040013_push_recipient.sql)
- [202612040014_trust_retention.sql](../supabase/migrations/202612040014_trust_retention.sql)
- [202612040015_validation_metrics.sql](../supabase/migrations/202612040015_validation_metrics.sql)
- [202612040016_review_submission_state.sql](../supabase/migrations/202612040016_review_submission_state.sql)
- [202612050017_recommendations.sql](../supabase/migrations/202612050017_recommendations.sql)
- [202612070018_hostel_lifecycle.sql](../supabase/migrations/202612070018_hostel_lifecycle.sql)
- [202612070019_hostel_announcements.sql](../supabase/migrations/202612070019_hostel_announcements.sql)
- [202612080020_admin_analytics.sql](../supabase/migrations/202612080020_admin_analytics.sql)
- [202612080021_campus_moderation.sql](../supabase/migrations/202612080021_campus_moderation.sql)
- [202612080022_order_deadline_clock.sql](../supabase/migrations/202612080022_order_deadline_clock.sql)
- [202612080023_support.sql](../supabase/migrations/202612080023_support.sql)
- [202612080024_membership_food.sql](../supabase/migrations/202612080024_membership_food.sql)
- [202612090025_membership_review_revision.sql](../supabase/migrations/202612090025_membership_review_revision.sql)

## Environment variable names referenced in source/tooling

Names only; no credential files or values were read for this inventory. Optional test/operations names are included.

`CI`, `EAS_BUILD_PROFILE`, `EXPO_ACCESS_TOKEN`, `EXPO_PUBLIC_APP_MODE`, `EXPO_PUBLIC_EAS_PROJECT_ID`, `EXPO_PUBLIC_RELEASE_ENVIRONMENT`, `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPPORT_EMAIL`, `GOOGLE_SERVICES_JSON`, `HB_BACKUP_KEY_BASE64`, `HB_INCIDENT_EMAIL_TO`, `HB_LOAD_SECONDS`, `HB_NATIVE_CRASH_TEST`, `HB_STAGING_PROJECT_REF`, `HB_WORKER_SECRET`, `HOSTELBITE_DEADLINE_BASELINE`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`

## Exact frontend DTO and command reference

These excerpts are copied from the inspected source to remove ambiguity about request and response field names. They are contracts, not new code. The service implementations and SQL catalog remain authoritative for transport and authorization.

Source: [marketplace entities](../mobile/src/domain/marketplace.ts)

```typescript
export type Category = 'Snacks' | 'Drinks' | 'Instant food' | 'Sweet treats';
export type Payment = 'Cash' | 'UPI' | 'Cash & UPI';
export type Status = 'pending' | 'accepted' | 'completed' | 'cancelled' | 'expired';
export interface Hostel {
  id: string;
  name: string;
  active: boolean;
  staged?: boolean;
  code?: string | null;
}
export interface Person {
  id: string;
  name: string;
  hostelId: string;
  room: string;
  open: boolean;
  suspended: boolean;
  admin: boolean;
  payment: Payment;
  phone: string;
  sharePhone: boolean;
}
export interface Listing {
  photoPath?: string;
  id: string;
  sellerId: string;
  hostelId: string;
  name: string;
  description: string;
  category: Category;
  price: number;
  stock: number;
  photo: string;
  published: boolean;
}
export interface Line {
  listingId: string;
  name: string;
  price: number;
  quantity: number;
}
export interface Order {
  id: string;
  buyerId: string;
  sellerId: string;
  hostelId: string;
  room: string;
  payment: Payment;
  lines: Line[];
  status: Status;
  createdAt: number;
  acceptedAt?: number;
  deadline: number;
  reason?: string;
}
export interface Review {
  createdAt?: number;
  updatedAt?: number;
  reply?: string;
  repliedAt?: number;
  orderId: string;
  buyerId: string;
  sellerId: string;
  stars: number;
  text: string;
}
export interface Message {
  read?: boolean;
  id: string;
  orderId: string;
  senderId: string;
  text: string;
  createdAt: number;
}
export interface Report {
  reviewOrderId?: string;
  category?: string;
  status?: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolution?: string;
  createdAt?: number;
  events?: { status: string; note: string; createdAt: number }[];
  id: string;
  reporterId: string;
  listingId?: string;
  reason: string;
  resolved: boolean;
}
export interface Marketplace {
  reviewedOrderIds?: string[];
  favorites?: { userId: string; listingId: string }[];
  pageCursors?: { listings: PageCursor | null; orders: PageCursor | null };
  serverNow?: number;
  preferences?: { orderAlerts: boolean; chatAlerts: boolean; listingAlerts: boolean };
  notifications?: {
    id: string;
    title: string;
    body: string;
    data: { orderId?: string; listingId?: string };
    read: boolean;
    createdAt: number;
  }[];
  version: 1;
  currentUserId: string;
  onboarded: boolean;
  hostels: Hostel[];
  people: Person[];
  listings: Listing[];
  orders: Order[];
  reviews: Review[];
  messages: Message[];
  reports: Report[];
  follows: string[];
}
export type PageCursor = { time: string; id: string; value?: string };
export const REQUEST_MS = 15 * 60_000;
export const PICKUP_MS = 30 * 60_000;

```

Source: [command union](../mobile/src/domain/marketplace.ts)

```typescript
export type Command =
  | { type: 'favorite'; listingId: string; saved: boolean }
  | { type: 'editReview'; orderId: string; stars: number; text: string }
  | { type: 'reviewReply'; orderId: string; text: string }
  | { type: 'readChat'; orderId: string; messageId: string }
  | {
      type: 'triageReport';
      reportId: string;
      status: 'reviewing' | 'resolved' | 'dismissed';
      resolution: string;
      note: string;
    }
  | { type: 'preferences'; orderAlerts: boolean; chatAlerts: boolean; listingAlerts: boolean }
  | { type: 'device'; token: string; remove?: boolean }
  | { type: 'readNotifications' }
  | { type: 'moderateListing'; listingId: string; hidden: boolean }
  | { type: 'moderateReview'; orderId: string }
  | { type: 'adminInvite'; email: string }
  | { type: 'request'; id: string; items: { listingId: string; quantity: number }[] }
  | { type: 'accept' | 'complete'; orderId: string }
  | { type: 'cancel'; orderId: string; reason: string }
  | { type: 'availability'; open: boolean }
  | { type: 'listing'; listing: Listing }
  | { type: 'stock'; listingId: string; stock: number }
  | {
      type: 'profile';
      name: string;
      room: string;
      hostelId: string;
      payment: Payment;
      phone: string;
      sharePhone: boolean;
    }
  | { type: 'follow'; sellerId: string }
  | { type: 'review'; orderId: string; stars: number; text: string }
  | { type: 'message'; id: string; orderId: string; text: string }
  | {
      type: 'report';
      id: string;
      listingId?: string;
      reviewOrderId?: string;
      reason: string;
      category?: string;
    }
  | { type: 'suspend'; sellerId: string; suspended: boolean }
  | { type: 'hostel'; id: string; name: string }
  | { type: 'hostelCreate' | 'hostelEdit'; id: string; name: string; code: string }
  | { type: 'hostelStatus'; id: string; active: boolean }
  | { type: 'resolve'; reportId: string };

/** Single-device reference implementation. Production must execute these invariants on the server. */
```

Source: [announcements adapter and DTOs](../mobile/src/services/announcements.ts)

```typescript
import { backend } from './backend';

export type Announcement = {
  id: string;
  title: string;
  body: string;
  publishedAt: string | null;
  expiresAt: string;
  read: boolean;
};

export type AnnouncementScope = 'hostels' | 'campus';
export type AdminAnnouncement = Announcement & {
  status: 'draft' | 'published' | 'expired' | 'archived';
  scope: AnnouncementScope;
  hostelIds: string[];
  creatorId: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  revision: number;
};

type Cursor = { at: string; id: string };
type Page<T> = { items: T[]; next: Cursor | null; canPublishCampus: boolean };
export type AnnouncementAction = {
  announcement_id: string;
  action: 'save' | 'publish' | 'unpublish' | 'archive';
  expected_revision?: number;
  title?: string;
  body?: string;
  expires_at?: string;
  scope?: AnnouncementScope;
  hostel_ids?: string[];
  confirmation?: string;
};


```

Source: [analytics adapter and DTOs](../mobile/src/services/analytics.ts)

```typescript
import { backend } from './backend';

export const trendMetrics = {
  requests: 'Requests created',
  accepted: 'Orders accepted',
  completed: 'Completed pickups',
  expired: 'Expired requests',
  repeated: 'Repeat purchases',
} as const;
export type TrendMetric = keyof typeof trendMetrics;
export type TrendDay = Record<TrendMetric, number | null> & { day: string };
export type Period =
  | { preset: 'today' | '7d' | '30d' | '90d' }
  | { preset: 'custom'; startDay: string; endDay: string };
export type AnalyticsOverview = {
  zone: string;
  startDay: string;
  endDay: string;
  asOf: string;
  pickupSince: string;
  hostelName: string | null;
  minimumHostelCount: number;
  totals: Omit<TrendDay, 'day'> & {
    reports: number | null;
    unassignedReports: number | null;
    support: null;
    activeHostels: number;
    activeSellers: number | null;
    registered: number | null;
  };
  trends: TrendDay[];
};
export type HostelMetrics = Pick<TrendDay, 'requests' | 'completed' | 'expired'> & {
  id: string;
  name: string;
  active: boolean;
  staged: boolean;
  activeSellers: number | null;
};
export type HostelAnalyticsPage = { rows: HostelMetrics[]; nextCursor: string | null };


```

Source: [moderation adapter and DTOs](../mobile/src/services/moderation.ts)

```typescript
import { backend } from './backend';
import type { ModerationStatus } from '../domain/moderation';

export const moderationPriorities = ['Low', 'Normal', 'High', 'Urgent'] as const;
export const moderationCategories = [
  'Food or packaging',
  'Misleading listing',
  'Abusive content',
  'Other',
] as const;
export type HostelScope = { id: string; name: string };
export type ModerationAccess =
  | { allowed: false }
  | {
      allowed: true;
      admin: boolean;
      userId: string;
      hostels: HostelScope[];
    };
export type ModerationFilters = {
  hostelId?: string;
  status?: ModerationStatus;
  category?: string;
  target?: string;
  priority?: number;
  assignment?: string;
  startDay?: string;
  endDay?: string;
};
export type QueueSort = 'newest' | 'priority';
export type Cursor = Record<string, unknown>;
export type PageResult<T, C = Cursor> = { rows: T[]; nextCursor: C | null };
export type ModerationRow = {
  id: string;
  hostelId: string | null;
  hostelName: string | null;
  status: ModerationStatus;
  category: string;
  target: 'listing' | 'review';
  priority: number;
  createdAt: string;
  revision: number;
  assignedId: string | null;
  assignedName: string | null;
  assignedAt: string | null;
  assignedBy: string | null;
  reporterResponse: string;
};
export type ModerationDetail = ModerationRow & {
  reason: string;
  assigneeEligible: boolean;
  content: {
    title: string;
    text: string;
    hidden: boolean;
    published?: boolean;
    stars?: number;
    reply?: string;
  } | null;
  actions: { admin: boolean; editDecision: boolean; addNote: boolean };
};
export type HistoryRow = {
  id: string;
  kind: 'assign' | 'decision' | 'note' | 'priority' | 'hide';
  actor: string;
  text: string | null;
  value: string | null;
  reason: string | null;
  response: string | null;
  createdAt: string;
};
export type ModeratorOption = {
  id: string;
  name: string;
  admin: boolean;
  hostels: string[] | null;
};
export type CaseAction = {
  action: HistoryRow['kind'];
  value?: string | null;
  reason?: string;
  response?: string;
};

async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  if (!backend) throw new Error('Moderation requires a live connection.');
  const query = backend.rpc(name, args);
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw new Error(error.message);
  return data as T;
}
export function readModerationAccess(signal?: AbortSignal) {
  return rpc<ModerationAccess>('hb_moderation_access_v1', {}, signal);
}
export function readModerationQueue(
  filters: ModerationFilters,
  sort: QueueSort,
  cursor: Cursor | null,
  signal: AbortSignal,
) {
  return rpc<PageResult<ModerationRow>>(
    'hb_moderation_queue_v1',
    { filters, sort_by: sort, after_cursor: cursor },
    signal,
  );
}
export function readModerationDetail(id: string, signal: AbortSignal) {
  return rpc<ModerationDetail>('hb_moderation_detail_v1', { report_id: id }, signal);
}
export function readModerationHistory(
  id: string,
  section: 'activity' | 'notes',
  cursor: Cursor | null,
  signal: AbortSignal,
) {
  return rpc<PageResult<HistoryRow>>(
    'hb_moderation_history_v1',
    { report_id: id, section, after_cursor: cursor },
    signal,
  );
}
export function readModeratorOptions(
  id: string | null,
  name: string,
  cursor: string | null,
  signal: AbortSignal,
) {
  return rpc<PageResult<ModeratorOption, string>>(
    'hb_moderation_staff_v1',
    {
      report_id: id,
      search_name: name,
      after_id: cursor,
    },
    signal,
  );
}
export function setModeratorScope(userId: string, hostelId: string, enabled: boolean) {
  return rpc<void>('hb_moderation_grant_v1', { user_id: userId, hostel_id: hostelId, enabled });
}
export function changeModerationCase(
  id: string,
  revision: number,
  key: string,
  change: CaseAction,
) {
  return rpc<{ revision: number }>('hb_moderation_action_v1', {
    report_id: id,
    expected_revision: revision,
    request_id: key,
    ...change,
  });
}

```

Source: [support adapter and DTOs](../mobile/src/services/support.ts)

```typescript
import { backend } from './backend';
export type Ticket = {
  id: string;
  order_id: string;
  status: string;
  assigned_id: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
};
export type SupportMessage = {
  id: number;
  kind: string;
  body: string;
  mine: boolean;
  created_at: string;
};
export type SupportDetail = {
  ticket: Ticket;
  messages: SupportMessage[];
  staff: boolean;
  admin: boolean;
};

```
