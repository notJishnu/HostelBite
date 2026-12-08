# Order deadline checks after lock waits

8 December 2026. Follow-up to the correctness stop in [Phase 4.5 findings](PHASE_4_LOAD_TEST_FINDINGS.md).

## Behavior and impact

PostgreSQL `now()` is fixed at transaction start. A command that began before an order deadline could wait for the marketplace lock and still accept or complete the order after the deadline. The expiry pass used the same stale time. New response and pickup windows could also start before their actual decision.

Migration `202612080022_order_deadline_clock.sql` captures `clock_timestamp()` after the relevant locks:

- Requests record the current creation time and a full 15-minute response window after inventory validation and row locks.
- Acceptance, pickup completion and cancellation check the current time after the order row lock. Acceptance locks its inventory in listing-ID order and checks again after those waits, before reserving stock. The acceptance timestamp and 30-minute pickup deadline use the same captured time.
- Expiry captures a fresh cutoff after the marketplace lock, retains the 500-order batch limit and locks the selected orders. Pending-order cancellation classifies expiry using current time.

The migration replaces the original base implementation now named `private.apply_command_phase1`, plus `private.cancel_order` and `public.hb_expire_orders`. The Phase 2 and Phase 4 authorization wrappers, command receipts, command RPC signatures, global lock, atomic reservation and stock return remain in place. Private functions remain inaccessible to student roles; scheduled expiry remains service-only. No historical rows, client payloads, secrets, grants to staff, or mobile screens change.

## Regression checks

From `mobile/`:

```powershell
npm run typecheck
npm run test:all
npm run test:deadlines:postgres
```

The regular suite includes an older-transaction regression for acceptance, pickup and expiry, plus response/pickup window timestamps and acceptance replay. Both new tests failed before the fix and passed after it.

Verified locally on 8 December 2026:

- TypeScript passed; the complete regular suite passed **68/68 tests**.
- The independent-session PostgreSQL suite passed **5/5 tests** after migration 022, including both RPC versions, marketplace/order/inventory lock waits, scheduled expiry, stock return exactly once, and the normal acceptance/retry control.
- The targeted PostgreSQL baseline without 022 failed at the intended assertion: `hb_command accept accepted after a market lock wait` (`true !== false`). It observed a blocked command before expiry and rejected the old implementation's eventual success. Earlier harness attempts failed startup/synchronization checks and are not counted as race evidence; persistent, prewarmed sessions removed Docker command startup from the timed section.
- Prettier passed for the changed JavaScript tests and package manifest. `git diff --check` passed. Disposable test containers were removed by the test cleanup hooks.

The explicit PostgreSQL suite requires Docker running and the official `postgres:17` image already cached. It uses a uniquely named disposable container, `--pull never`, `--network none`, no published ports, synthetic records, and independent authenticated sessions. It omits cron registration and substitutes minimal Auth/Storage tables. It exercises both command versions, marketplace/order/inventory lock waits, service-role expiry, and an on-time acceptance/retry control. It removes only its own container and anonymous volume. It never connects to Supabase or sends push notifications.

To check that the integration regression detects the old implementation, run the targeted test in a fresh container without migration 022:

```powershell
$env:HOSTELBITE_DEADLINE_BASELINE = '1'
node --test --test-name-pattern='both command versions' tests/orderDeadline.postgres.test.mjs
Remove-Item Env:HOSTELBITE_DEADLINE_BASELINE
```

This baseline is expected to fail. The environment switch affects only this isolated test harness.

## Rollout and recovery

This is a source implementation, not a hosted deployment. Reconcile the hosted migration ledger and installed function definitions before applying 022 in sequence; earlier dashboard deployments did not necessarily populate the CLI ledger. Do not replay the initial bundle. Validate in staging, then deploy the migration transactionally. Existing mobile clients remain compatible; no APK rebuild is required for the server correction.

Before rollout, save the installed definitions of the three affected functions using `pg_get_functiondef` and retain the normal database backup. If rollout verification fails, contain new orders and use a reviewed forward migration to restore those saved function definitions in a transaction, retaining their original privileges. Restoring the old logic reintroduces the deadline race, so keep ordering contained until corrected. Do not delete orders, replay old migration files, reverse stock rows, or overwrite the ledger as rollback. There is no data backfill or irreversible data conversion in 022.

Hosted acceptance must verify expired acceptance and pickup rejection, expiry stock return exactly once, normal acceptance with a 1,800-second pickup interval, idempotent retry, and old-client compatibility. This targeted correction does not establish peak capacity, worker recovery, Realtime behavior, or completion of the remaining Phase 4.5 stages. The health/moderation shared lock is outside this fix.
