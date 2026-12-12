# Phase 2 regression hardening

12 December 2026. Local verification only. The hosted migration ledger, RPC availability, and deployed deadline and membership definitions remain unverified. [Hosted owner checklist](HOSTED_SUPABASE_OWNER_CHECKLIST.md)

## Tests added

Four tests were added to the [independent-session PostgreSQL suite](../mobile/tests/orderDeadline.postgres.test.mjs):

- **022, expiry race:** Uses separate sessions and verifies the blocked session is waiting on the intended marketplace lock holder. Covers expiry versus acceptance, completion and cancellation with each side winning. Checks final state and stock, including that a subsequent sweep does not restore stock twice.
- **022, cancellation after a lock wait:** Starts cancellation before the accepted order's deadline and holds the lock across it. The cancellation loses to pickup timeout and the fixture retains the timeout reason. Existing tests cover acceptance and completion after marketplace or order-row waits, acceptance after an inventory-row wait, and competing buyers for the last unit.
- **022, lost response:** Commits an acceptance and discards its result. Replays the same payload and request ID through the legacy RPC after pickup expiry. The replay succeeds from the receipt without repeating acceptance, stock reservation or its notification. A changed payload with that ID is rejected.
- **025, membership revision:** Rejects a stale review after a same-hostel renewal, and rejects the wrong hostel even with the current revision. Two administrators submit different decisions for the same revision behind a verified lock barrier. Only one decision applies. Replaying it with the old revision rejects, and exactly one audit event remains.

The PostgreSQL harness uses a randomly named disposable container, `--network none`, `--pull never`, no published ports, and synthetic data. It applies migration SQL only inside that database and skips hosted scheduler registration. The regular suite uses local fixtures and mocked services.

## Exact verification commands and results

Run from `mobile` in PowerShell. Docker Desktop was started locally. The first command labels the already cached PostgreSQL 17.9 image for the harness. No image pull was needed.

```powershell
docker tag postgres:17.9-bookworm postgres:17
npm ci --ignore-scripts --no-fund --no-audit
npm ls @sentry/react-native --depth=0
& ./node_modules/.bin/prettier.cmd --write tests/orderDeadline.postgres.test.mjs
npm run typecheck
npm run test:all
npm run test:deadlines:postgres
git diff --check
```

| Check | Result |
|---|---|
| Lockfile install | Passed. Installed 568 packages. Lifecycle scripts were disabled. |
| Sentry dependency | `package.json` and `package-lock.json` already pin `@sentry/react-native@8.38.0`. A clean locked install restored the missing local package, and `npm ls` confirmed the pinned version. No manifest, lockfile, or import change was needed. |
| TypeScript | Passed after the locked install. The earlier missing-module and cascading implicit-any diagnostics did not reproduce. |
| Regular tests | 78 passed, zero failed or skipped. |
| Independent PostgreSQL | 12 passed, zero failed or skipped. An earlier run before the final cancellation case passed 11. |
| Formatting and diff | Prettier formatted the changed test file and `git diff --check` passed. |

## Deployment tooling review

[prepare-deployment.mjs](../supabase/prepare-deployment.mjs) still collects every migration and unconditionally writes the tracked `supabase/deploy-initial.sql` before handling `--serve`. The checked-in bundle is the historical 001–005 bundle, while regenerating today would include 001–025. The HTML's five-migration label does not enforce the range. The script was inspected only.

Recommended safeguard: make preview read-only by default. Require explicit fresh-database intent, an explicit migration range and a new output path outside the tracked bundle for generation. Use exclusive creation so existing targets cannot be overwritten. Add offline tests proving that default and preview invocations cannot mutate the tracked bundle, and keep scheduler SQL in a separate review path.

## Remaining gaps and next action

The new cases establish local ordering and invariants. They do not establish hosted behavior or endurance under load. Useful follow-ups are a target hidden behind the 500-row expiry batch, a retry whose first transaction rolled back before writing a receipt, and missing or malformed membership revision values. Review these test results and the proposed tooling guard, and obtain the owner's hosted ledger/catalog results before planning any rollout.

**Files changed this turn:** `mobile/tests/orderDeadline.postgres.test.mjs` and this report. The pre-existing food probe change and untracked documents were preserved. No production access, hosted migration execution, commit or push occurred.
