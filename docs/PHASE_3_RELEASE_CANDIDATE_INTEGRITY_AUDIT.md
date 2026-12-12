# Phase 3 release candidate integrity audit

12 December 2026. Release candidate `b2fa7e31a3b58306690807b1bbe1a15a90ad144b`. Audited the local `sayan` working tree at `424b655132734dfa5c63dfafaf00267b894c6bce`. The current tree includes later work that is outside the release candidate's recorded commit. No remote was contacted.

## Final local verification

| Check | Result |
|---|---|
| TypeScript | Reran `npm run typecheck` from `mobile`. Passed. |
| Syntax, formatting, Git diff | Reran `node --check` for both changed scripts, Prettier check for the PostgreSQL test, and `git diff --check`. Passed. Git reported a Windows LF-to-CRLF worktree warning. |
| Regular tests | Phase 2 recorded 78 passed, zero failed or skipped. This audit did not rerun the suite because it executes migration SQL in PGlite. |
| Independent PostgreSQL | Phase 2 recorded 12 passed, zero failed or skipped. This audit reviewed the assertions and harness source without running migrations. |
| Food boundary probe | Phase 1 follow-up verified all 21 requests with mocked `fetch`, including the corrected nested payload. The current diff matches that correction. No live probe ran. |

[Phase 1 local evidence](PHASE_1_LOCAL_READINESS_FOLLOWUP.md) · [Phase 2 test evidence and commands](PHASE_2_REGRESSION_HARDENING.md)

## Changed-file inventory

Git reported two unstaged tracked edits and no staged changes. The cached `origin/sayan` comparison reported six local commits ahead. That count was not refreshed.

| File | Status and finding |
|---|---|
| `mobile/scripts/live-boundary-check.mjs` | Existing unstaged change. One line replaces food `payload.listingId` with `payload.id`, matching 024. |
| `mobile/tests/orderDeadline.postgres.test.mjs` | Existing unstaged change. Adds the intended four regression cases and expands their lock helpers. No product behavior change. |
| `docs/HOSTED_SUPABASE_OWNER_CHECKLIST.md` | Pre-existing untracked checklist. |
| `docs/HOSTED_SUPABASE_VERIFICATION.md` | Pre-existing untracked hosted evidence report. |
| `docs/PHASE_1_LOCAL_READINESS_FOLLOWUP.md` | Pre-existing untracked local gap analysis and probe verification. |
| `docs/PHASE_2_REGRESSION_HARDENING.md` | Pre-existing untracked test and dependency evidence. |
| `docs/PHASE_4_5A_DEADLINE_REMEDIATION_PLAN.md` | Pre-existing untracked deadline proposal. |
| This audit | Added during Phase 3. |

The tracked diff is consistent with the stated work. No unrelated tracked edit was found. All existing modifications and untracked files were preserved.

## Test isolation and assertion review

The suite creates a randomly named Docker container from cached `postgres:17` with `--pull never` and `--network none`. It inspects the container before SQL to verify no published ports and that it is unprivileged. Every PostgreSQL client starts under `docker exec` for that name, using the in-container default PostgreSQL socket/database rather than a project URL. Roles, Auth/Storage schemas, people, and devices are synthetic. The scheduler migration is omitted. The backup test also operates inside the same container. The teardown removes only the uniquely named test container if this invocation created it. This audit did not invoke setup or teardown. The current Docker context points to a local Windows named pipe, with no `DOCKER_HOST` or `DOCKER_CONTEXT` environment override detected. [Harness](../mobile/tests/orderDeadline.postgres.test.mjs)

Under the inspected configuration, the suite has no route to the hosted database. As defense in depth for other machines, require a local Docker context, explicitly pass the in-container Unix socket to PostgreSQL clients, and assert a test-only database identity before loading SQL. The harness currently inherits Docker context selection. Keep the baseline override `HOSTELBITE_DEADLINE_BASELINE` unset for release verification because it intentionally skips migration 022.

| Coverage | What the test proves | Limit |
|---|---|---|
| 022 deadline after lock acquisition | Independent sessions observe the intended blocker using `pg_blocking_pids()`, then compare the database clock to the deadline before and after release. The new cancellation test verifies the pickup-timeout reason and single stock restoration. Existing tests cover both RPC versions for the marketplace-lock crossing, and V2 for row-lock cases. | Fixed fixture durations still require the observer to see both sides of the deadline. Tests fail if that ordering is not established. The 500-row sweep omission case remains open. |
| 022 expiry races and stock | Each acceptance, completion and cancellation case exercises both deliberate winner orders. The losing session is observed waiting on the named lock owner. Final state and listing stock are checked, then a subsequent sweep must leave stock unchanged. The existing last-unit test covers several buyers and competing cancellations. | Controlled ordering rather than a throughput test. Winner-side expiry cases pre-age the synthetic deadline. Independent overlapping multi-line reservations remain useful additional evidence. |
| 022 lost response | Commits V2 acceptance, discards the result and replays the same key and payload through the legacy RPC after pickup expiry. Asserts preserved acceptance time, restored stock, one receipt, one acceptance notification and rejection of a changed payload. | Simulates a lost response by discarding it after commit. No transport fault or rollback-before-receipt is tested. |
| 025 stale and concurrent reviews | Same-hostel renewal keeps the hostel equal and proves the timestamp changed. A separate case supplies the fresh revision with the wrong hostel. Two distinct admin sessions use the same revision across a verified barrier. Only the first decision applies. Exact replay rejects, verified status remains and the audit count is one. | Direct fixture profile move isolates the membership guard. Missing or malformed revisions and native UI recovery after a stale decision were not covered by the new test. |

## Dependency and deployment integrity

`git diff --exit-code b2fa7e31 -- mobile/package.json mobile/package-lock.json supabase` passed. There are no dependency version, lockfile, migration or deployment-tooling changes relative to the release candidate. The installed Sentry package is the already-pinned `@sentry/react-native@8.38.0`. The Phase 1 typecheck blocker was local installation drift and is resolved by the Phase 2 locked install and the fresh passing typecheck.

The tracked initial bundle contains 001–005. The generator enumerates all 25 migration files and writes the tracked bundle before checking `--serve`, while its page still describes five migrations. The risk is accidental regeneration followed by manual replay. The safeguard should make preview read-only, require an explicit migration range and fresh-database intent for generation, and use exclusive creation in a designated untracked output directory outside the tracked bundle. Test those guards offline. This audit neither ran nor changed the generator. [Bundle generator](../supabase/prepare-deployment.mjs) · [Historical bundle](../supabase/deploy-initial.sql)

## Hosted blockers and release decision

The owner checklist, hosted report and local follow-ups agree on the open hosted gates: reconcile migration 018–025 ledger entries with installed objects, check all eight RPC signatures and effective grants, verify Data API schema exposure and dispatch separately from PostgreSQL catalog presence, and compare the deployed 022 function bodies and command chain plus the 025 membership body. The wording in the earlier hosted report about the bad food payload describes the historical probe. It has since been fixed locally. The earlier local Sentry blocker is also resolved. Neither correction establishes hosted parity. The December 11 `404/PGRST202` results remain unresolved and do not prove that a migration is absent.

**Keep the candidate in local review and hold public release.** First obtain the owner's sanitized catalog and ledger outputs, exposure setting, and private body-comparison verdicts. Then establish trusted evidence for the exact release revision with the intended changes. The December 11 release check also leaves required merge enforcement, sustained endurance, backup/off-site restore, monitoring activation, and physical Android acceptance open. No production access, migration execution, Git write, deployment or destructive action was performed in this audit. [Owner checklist](HOSTED_SUPABASE_OWNER_CHECKLIST.md) · [Hosted evidence](HOSTED_SUPABASE_VERIFICATION.md) · [Launch gates](LAUNCH_CHECK_2026-12-11.md)
