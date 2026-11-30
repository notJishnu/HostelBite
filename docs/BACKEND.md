# Live backend integration

The current build is a local demo, not a deployed marketplace. Its TypeScript transaction engine is a reference specification, not an authorization boundary. Do not connect a shared JSON document to this client or trust client-supplied roles, clocks, prices, or inventory.

## Proposed service

Supabase Postgres, Google Auth, Storage, and Realtime are the proposed next integration. No project or account has been created. Confirm current free allowances at https://supabase.com/pricing before provisioning; free hosting is a budget constraint, not a guarantee for 1,000 users. Expo framework documentation: https://docs.expo.dev/.

## Tables and interfaces

- `hostels`: id, name, active. Admin-created; do not seed fictional hostels in production.
- `profiles`: auth user id, name, hostel id, room, open, selling suspension, payment preference. Private contact details stored separately; never return hidden numbers in public responses.
- `admin_members`: explicitly granted by trusted server tooling, never editable through a profile form.
- `listings`: seller and hostel ids, name, description, category, integer price in paise, available quantity, image object path, published flag. Validate ownership, suspension, and hostel membership on writes.
- `orders` and immutable `order_lines`: buyer/seller/hostel ids, status, server timestamps/deadline, room and payment snapshots, line names/prices/quantities, cancellation reason.
- `messages`: order and author ids, body, server timestamp. Participants only. Pre-order chat remains an open decision; the demo implements order chat.
- `reviews`: unique order id, buyer/seller ids, 1–5 stars, optional text up to 500 characters. Buyer-only create after server-verified completion.
- `follows`, `reports`, `device_tokens`, `notification_outbox`, and append-only `admin_audit_events`.

Translate the `Command` union in `mobile/src/domain/marketplace.ts` into authenticated operations returning authoritative entity state and error codes. Replace the local store at that boundary. Generate database types once actual migrations exist.

## Transaction rules

1. Derive request actor from the session and prices from the database. Validate same hostel, one seller, published stock, positive quantities, open/non-suspended seller, and no self-purchase. Use per-buyer idempotency keys. Requests do not reserve stock.
2. Acceptance locks the order and all listing rows in deterministic order. Check server deadline and every quantity before decrementing all stock and setting the 30-minute deadline in one transaction. Reject the whole order on shortage. Concurrent acceptance must never oversell.
3. Completion, cancellation, and expiry lock the order. Release stock only on accepted-to-cancelled transitions; retries must not release twice. Reject completion at or after the deadline.
4. Schedule server expiry at 15 minutes for pending requests and 30 minutes for accepted orders. Every mutation also checks the deadline. Expiry must work when all clients are offline.
5. Hostel transfer locks the profile, rejects active orders, unpublishes old listings, and closes the shop. Coordinate requests/acceptance with that lock to prevent races.
6. Suspension closes selling and cancels pending requests. Accepted orders remain for admin review and completion/cancellation. Buying remains available.

## Security and launch gates

Enable row-level security on every exposed table and storage bucket. Test using distinct authenticated users, not a service key. Same-hostel feeds do not imply verified residency; students self-select. Never make roles client-editable or ship service-role secrets. Restrict photo writes to owners and validate file size/type.

Google sign-in requires provider configuration, native app IDs, deep links, redirect allowlists, and secure session storage. Remove demo account switching and local admin access entirely from live builds.

Push delivery uses a transactional outbox with retries/deduplication and invalid-token cleanup. Order/message alerts go to participants; new-listing alerts only to opted-in followers. Request device notification permission in context. Following in the demo does not send a push.

Before pilot, verify concurrency, cross-hostel isolation, server-only expiry, auth refresh/logout, offline retries, duplicate submits, durable photos, phone privacy, and report handling. Add account deletion, privacy notice, notification controls, support contact, backups, and operational alerts before public distribution. Store costs are separate from hosting. No production backend implementation or migration is included in this milestone.
