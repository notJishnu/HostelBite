# Local load follow-up — 9 December 2026

Follow-up execution and current release blockers are tracked in the [11 December launch check](LAUNCH_CHECK_2026-12-11.md). Docker/browser approval access is working again; earlier failed runs below remain historical evidence.

The checked-in driver is `mobile/tests/load.postgres.test.mjs`, sharing the disposable PostgreSQL bootstrap/cleanup with the deadline suite. Run `npm run test:load:postgres` from `mobile` for the three-minute gate. CI now runs that gate and retains synthetic JSON evidence.

The model is exploratory: eight buyer/seller pairs during warm-up/normal traffic, then sixteen pairs across two hostels (twelve in the busy hostel). Every five seconds each active pair reads a snapshot and requests, accepts, then completes or cancels an order. Three independent service sessions claim and settle fake notifications; a deliberate 30-second worker outage creates a backlog. Expiry is invoked manually. Database role claims are synthetic, and no Auth service, HTTP connection pool, Realtime subscription or real push provider is exercised.

The driver measures per-call and offered-schedule latency, checks stock conservation after each round, rejects unrelated order/cross-hostel listing exposure, checks deadlocks, reconciles recipients and prevents duplicate settlement. It aborts if the offered schedule is over 30 seconds late or the Node event loop stalls for five seconds. These guards distinguish invalid local measurement windows from successful endurance evidence. Concurrent tasks now all settle before failure evidence is finalized, preventing counters from changing while the report is being written.

## Three-minute gate

Run `7c45642e` passed on local PostgreSQL 17.12 (Debian x86_64, 100 configured connections): 37 rounds, **1,984 operations**, **1,728 simulated notification settlements**, maximum eligible backlog **336**, and final backlog zero. Every recorded stock/isolation assertion passed and no deadlocks were recorded. This gate establishes short local correctness/recovery at the stated synthetic mix, not hosted capacity or a pilot SLA.

Evidence: `mobile/artifacts/load/7c45642e.json` (ignored local artifact).

## Endurance attempts — not passed

- An initial npm launcher used single quotes in the test selector, which Windows passed incorrectly. It ran no load workload. Its known test processes/container were stopped and cleaned up; the npm script now uses a selector without shell quoting.
- Run `bd97988a` requested 7,200 seconds but stopped on a SQL timeout. The last complete window was 165 seconds with zero backlog, invariant failures, active cohort orders or deadlocks. Sixteen snapshot calls then recorded roughly 47 minutes before a 60-second timer ran. The tool runtime restarted around this interval. These elapsed times cannot be reported as database performance; the exact environmental cause was not established.
- Run `90fd65c9` used a temporary keep-awake request and explicit event-loop monitoring. It reached 202 completed rounds and the last complete window at 1,005 seconds. The saved report contains **12,558 operations**, **10,976 simulated settlements**, peak backlog **336**, zero backlog/invariant failures/deadlocks in the final valid window, and a **41,487 ms event-loop gap**. The guard correctly failed the run. The 15-minute pending-order expiry check was reached, but the 30-minute natural pickup expiry and full two-hour acceptance were not completed. Small counter differences between the console and this failed JSON report motivated the task-settlement fix above; the JSON count is used here.

Evidence: `mobile/artifacts/load/bd97988a.json` and `mobile/artifacts/load/90fd65c9.json`. These are failed/invalid attempts, not successful endurance results. Do not relax the stall guard or inflate timeouts to call them passes.

## Remaining execution

On 11 December, run `a8144752` again requested 7,200 seconds. It failed after a 508,534 ms event-loop gap and SQL timeout while the tool runtime was replaced. It completed 121 rounds; the last complete window was 600 seconds with zero backlog, invariant failures, active cohort orders and deadlocks. The final report records 7,376 operations, 6,432 simulated settlements and peak backlog 336. This is another invalid endurance attempt, not a pass. Cleanup is handled by the test's teardown. See the current launch check for release implications.

On an uninterrupted Windows machine, `./scripts/load-test.ps1 -DurationSeconds 7200` keeps only that invocation awake and restores the prior execution-state request afterward. It does not change persistent power settings. A manual-only `Isolated endurance` GitHub workflow is also prepared for a dedicated runner, with no hosted credentials, a network-disabled database container and synthetic evidence uploads. It has not been launched from this chat.

The latest Docker/browser actions requiring escalation could not proceed when automatic approval review hit an account usage limit. That review failure was not a safety rejection. Full endurance, authenticated hosted rollout, native acceptance and production backup/alert activation remain open.
