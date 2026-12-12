# Phase 1 local readiness follow-up

12 December 2026. This is local source and test evidence. Hosted migration history, the eight RPC definitions and grants, API cache state, and the installed deadline fix remain unverified. [Hosted verification](HOSTED_SUPABASE_VERIFICATION.md) · [Owner checklist](HOSTED_SUPABASE_OWNER_CHECKLIST.md)

The food-information boundary probe now sends `{ action: 'read', payload: { id: 'boundary-check' } }`, matching migration 024's lookup. This corrects the nested payload after RPC dispatch. It cannot explain the December 11 `PGRST202` errors, which occurred during RPC resolution.

## Existing regression coverage

The [PGlite backend suite](../mobile/tests/backend.test.mjs) loads migrations through 025 and exercises SQL behavior using synthetic Auth and Storage. The [independent-session PostgreSQL suite](../mobile/tests/orderDeadline.postgres.test.mjs) covers actual database locking. Browser fixtures intercept RPCs and establish client behavior only. The table describes checked-in coverage, not a fresh run of those suites.

| Migration | Checked-in coverage | Useful remaining evidence |
|---|---|---|
| 018 · Hostel lifecycle | Staging, verified codes, duplicate directory records, hostel pause/reactivation, existing orders and chat, stock restoration and same-hostel photo rules. | Test pause propagation with actual local Realtime and a client holding cached inventory. |
| 019 · Announcements | Drafts, publication, targeting, expiry, read state, campus grant, fan-out deduplication and eligibility. Mocked worker tests cover fan-out failure and expired preflight without holding up order delivery. | Independent overlapping announcement fan-out and audience-change checks with a stubbed provider. |
| 020 · Analytics | Kolkata boundaries, original hostel, protected small counts, completion/expiry/repeat logic, report attribution, and bounded responses on 24,000 synthetic orders. | Seed reviews and listing reports before 020 and assert stable backfill attribution directly. |
| 021 · Moderation | Hostel grants and revocation, deterministic paging, protected notes, reassignment, stale revisions, and compatibility with legacy commands. | Independent concurrent grant revocation and staff mutation, with no stale write or duplicate event. |
| 022 · Deadline clock | Both RPC versions reject late acceptance and completion after the marketplace lock. V2 also covers order-row and acceptance inventory locks. The suite checks scheduled expiry, timely acceptance, a same-key retry and last-unit contention. Single-connection checks cover fresh request windows and expiry/restoration. | See prioritized deadline gaps below. |
| 023 · Support | Participant privacy, assignment, revisions, replies and escalation. The browser fixture verifies request construction and interaction. | Targeted deletion scrub assertions for support ticket and event contents, plus contention between staff revocation and a queued support write. |
| 024 · Membership and food | Hostel change invalidates membership. Seller food data saves and reads correctly. Past-date requests and accepts fail. | Assert the wrapper's late food rejection rolls back stock, order state, notification and receipt writes for both command entry points. |
| 025 · Review revision | The backend fixture rejects a stale review after a hostel change and accepts a fresh one. The browser fixture checks that `hostelId` and `expectedUpdatedAt` are sent. | Isolate stale timestamp behavior from the hostel mismatch and exercise concurrent reviewers. |

## Priority gaps

**022 — deadline outcomes and retries.** Add direct expiry-versus-acceptance and expiry-versus-completion races with each permissible winner. Confirm one state transition per window and the expected stock, receipts and notification counts. A separate expiry call and a separate late command are useful controls but do not prove a race. Add manual cancellation waiting across the deadline, including a target skipped by the bounded 500-row sweep. Verify a delayed request still gets a full 15 minutes in an independent-session test. Replay a committed acceptance after losing the response and after its deadline, using the original payload and request ID across legacy and V2. Confirm no second reservation, deadline rewrite or acceptance event, and check rejection of a changed payload with that ID. Use database-clock bounds and observed lock blockers, not fixed sleeps alone.

**025 — same-hostel staleness.** Read version A from the queue, submit a new request for the same hostel, and reject a decision using version A even though the hostel matches. Confirm no review or audit entry was written, then accept the latest version. Test the inverse with a current timestamp and wrong hostel, and reject omitted or malformed expected timestamps. Have two authorized staff sessions submit different decisions against one revision, then verify one winner and one audit event. Use the exact timestamp text returned by the queue, including fractional precision. The current cross-hostel test changes both the hostel and timestamp, so it can pass even if the timestamp check regresses.

## Deployment tooling review and local-only proposal

- [Initial bundle generator](../supabase/prepare-deployment.mjs) enumerates every SQL migration and unconditionally overwrites `supabase/deploy-initial.sql`, even when launched with `--serve`. The tracked bundle contains 001–005, while regenerated SQL would include 001–025. Its HTML still says “Five migrations.” The script generates or serves SQL locally. The replay risk comes from a human executing the resulting text against an existing project.
- [Incremental review server](../supabase/review-update.mjs) defaults to 007–009, selects historical SQL by flags through 017, and can include scheduler configuration. It does not inspect a target, reconcile the ledger or verify prerequisites. The [push scheduler SQL](../supabase/configure-push.sql) targets the hosted worker. A review page should never be treated as evidence of deployment or approval to execute its contents.
- Proposed local follow-up after review: preserve the historic bundle as an immutable artifact. Require explicit fresh-bootstrap intent and an explicit version range for generation. Default to an untracked output path and refuse to overwrite the tracked bundle. Make review require an explicit migration selection, show its IDs and checksum, and keep scheduler SQL in a separate preview. Add offline tests with temporary files for ambiguous or absent selection, output protection and exclusion of scheduler SQL. Validate new deadline and membership regressions only in a separately authorized fresh, isolated database. Do not run the production scheduler, replay against an existing project, or infer a safe replay order from the reported 404s.

## Fresh local checks and blockers

- **Passed:** 27 offline domain, retry, navigation, network, moderation and mocked push-worker tests. A separate fixture executed all 21 calls in the boundary script with `fetch` replaced in-process and verified the exact food payload. No network request was made.
- **Blocked:** `npm run typecheck` reported missing `@sentry/react-native` in the local dependency tree (`TS2307`) and an implicit-any diagnostic in the same module's callback (`TS7006`). Recheck after restoring dependencies from the lockfile. No source change was made for that error.
- **Not run:** database suites and full `test:all` load migration SQL. The hosted boundary script was exercised only under the mock. No migration execution, production contact, grant/configuration change, commit or push occurred.
- **Changed files:** `mobile/scripts/live-boundary-check.mjs` and this report. Existing untracked documents were preserved.

The owner still needs to provide sanitized ledger/catalog results and the deployed 022/025 body comparison. The local dependency baseline and the proposed regression and tooling changes remain separate work.
