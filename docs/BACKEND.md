# Live backend

## Deployment status — 2 December 2026

Project: `emjhjgcxdtrhiyoarmon`, existing free Supabase project. Five migrations were applied through the SQL editor as one transaction using `supabase/deploy-initial.sql`. Both `delete-account` and `push-dispatch` were deployed through the function editor. The administrator has signed in and added KP-12 through the app. No sample products or invented room numbers have been inserted.

The dashboard verification returned 17 private tables, zero private tables without RLS, two active cron jobs, one private photo bucket, realtime publication membership, and no anonymous command permission. The admin invitation for the user-confirmed Google email is registered; administrator activation and browser sign-in were verified on 3 December 2026.

Phase 1 follow-up migrations 006–013 are also deployed as of 4 December 2026, including bounded pages, monitoring and push recipient checks.

Phase 2 migrations 014–016 are deployed as well: saved food, seller trust/history, review replies/edits, report decisions with private admin notes, read cursors with realtime invalidation, exclusion of controlled acceptance fixtures from trust/sales totals, and buyer-only submission markers for hidden reviews. Core two-account browser acceptance is recorded in PHASE2.md; the explicitly labelled test fixture is unpublished/hidden and retained for audit, with no real pickup or payment.

Phase 3 migration 017 is deployed as of 5 December 2026. `hb_recommendations_v1` returns at most four same-hostel available candidates ranked by the signed-in buyer's saved food, follows and completed non-validation pickups. It uses a fixed empty search path, rejects anonymous execution and never returns another buyer's preference records. See `PHASE3.md` for UI and release acceptance status.

**Do not rerun the initial bundle on this project.** Dashboard deployment does not populate the Supabase CLI migration ledger. Before switching to `db push`, reconcile all seventeen migration versions with the verified remote schema; do not blindly replay them. Future changes belong in new versioned migrations.

## Authorization and transactions

Student data lives in `private`, with RLS enabled and no direct student table grants. Public security-definer RPCs use a fixed empty search path and explicit checks against `auth.uid()`. `hb_bootstrap` requires a confirmed Google identity, creates the profile, and consumes server-managed administrator invitations. Client metadata cannot grant roles.

`hb_snapshot` returns only permitted hostel data and participant orders/messages. Phone numbers are stored separately and hidden unless explicitly shared in the same hostel. Old order counterparts do not expose their current room across hostel boundaries. Storage reads require ownership, admin access, or the current listing hostel; uploads require an onboarded, unsuspended owner. Photos are immutable JPEG/PNG/WebP objects limited to 2 MB.

`hb_command` applies authoritative server validation and idempotency receipts. Prices and room/payment details are captured at request time. Pending requests expire after 15 minutes without reserving inventory. Acceptance reserves all items atomically and starts a fixed 30-minute pickup deadline. Cancellation and expiry release accepted stock exactly once. A global transaction advisory lock serializes market mutations for pilot correctness; benchmark before scaling beyond the pilot.

The mobile client persists the original command and request key before sending. A failed response cannot silently produce a new order ID on retry. An unresolved previous action is reconciled before another action can proceed. Native pending records use SecureStore; the web preview uses session storage, so recovery across closing the entire web session is not guaranteed. Pending records older than 29 days fail closed because server receipts expire after 30 days.

## Operations

`hostelbite-expiry` runs every minute; transactions also expire overdue orders before operating. This can update the displayed status up to a minute after its exact deadline while offline, but the server rejects acceptance/completion at the deadline. Maintenance removes old receipts, stale push jobs, and eligible notifications.

`hb_changes` publishes a per-hostel revision with select-only RLS. Clients refresh on changes, resume, and every 30 seconds in foreground. `hb_snapshot_v2` bounds initial feed/history while retaining active orders; `hb_command_v2` returns the bounded snapshot. `hb_page_v2` provides globally sorted, filtered listing pages and role-filtered order pages. `hb_detail_v1` authorizes individual records. Profiles, reviews, messages, reports and seller inventory retain snapshot semantics for the pilot.

Push uses a transactional queue, three-minute worker leases, bounded retries, Expo tickets/receipts, and device ownership checks. The authenticated dispatcher is scheduled every minute; Expo/FCM credentials and worker authorization are configured. Order/chat/operations use high delivery priority, listing alerts use normal priority, and the server attaches the intended recipient ID for foreground presentation. Delivery is at least once; a worker crash after sending can produce a duplicate notification.

Operational monitoring runs every five minutes. Coarse client error reports are rate limited and retained seven days. Health scans deduplicate admin alerts hourly and clear recovered conditions. Diagnostic tables have RLS and no direct student grants; health and monitoring RPCs require the admin role. This reports coarse app errors and service health, not native OS crash stacks.

`delete-account` validates the bearer token with Auth before invoking `hb_close_account`, deleting owned photos, and removing the Auth user. The last administrator must appoint another admin first. The RPC cancels active orders, removes contacts/tokens, redacts messages/reviews and rooms, and retains minimal anonymized transaction records. Storage/Auth deletion failures require retry. Both functions use custom authentication, with legacy-secret JWT gateway verification disabled.

## Remaining pilot gates

Expo project linking, FCM credentials, private worker-secret configuration and scheduling are complete. Native sign-in and scheduled push delivery have been observed on the connected phone. Remaining pilot acceptance covers two-account transactions, Android accessibility/process-kill behavior, disposable-user deletion, and backup/restore procedures. Confirm the published privacy/support destination before broad distribution. Photo replacement can leave unreferenced objects; implement a safe object cleanup job before substantial usage. The starter app icon still needs replacement. Native notification responses refresh permitted data before navigating, fall back to the inbox for stale/inaccessible records, and discard callbacks when the signed-in account changes. Notification payloads cannot supply arbitrary URLs or screen names.
