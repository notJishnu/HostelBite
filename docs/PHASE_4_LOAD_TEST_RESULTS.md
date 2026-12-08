# Phase 4.5 local load test results

8 December 2026. Run `hb260a` against `sayan` at `4fc4b83`. Scenario definitions and prior evidence are in the [approved plan](PHASE_4_LOAD_TEST_PLAN.md) and [audit](PHASE_4_LOAD_TEST_AUDIT.md).

## Environment and safety

- Docker Engine 29.8.0, Docker Desktop on Windows 11 build 26200, Linux amd64, PostgreSQL 17.9 Debian and Node 24.13.0. Docker's Linux VM exposed 16 logical CPUs and approximately 15.3 GiB of RAM. PostgreSQL advertised 100 connections, including 3 reserved for superusers and 0 additional reserved connections. Server zone was UTC. Each API request opened a separate loopback PostgreSQL session. There was no production-equivalent connection pool.
- Started a new PostgreSQL container with `--network none --pull never` from a cached image. Docker inspect showed no published ports and a non-privileged container. The runtime observed only loopback and no IPv4 routes. The database, test HTTP facade, scheduler, driver, worker shim and push stub ran inside the same network-disabled container. The session guard checked `hb45_hb260a` and its `hb260a` marker on every SQL connection. API and mock provider used loopback ports 18450 and 18451. Both the baseline's signed fixture claim format and the focused run's compact HS256 JWT validated audience `hostelbite-local-hb260a` and denied a different audience. Claims were transaction-local. This checks the local facade and PostgreSQL role boundary, without exercising Supabase token issuance.
- PostgreSQL ran migrations through 021. Local Auth, Storage and schedule registration were minimal stand-ins. Migration 004 used a temporary local copy with only the unavailable `CREATE EXTENSION pg_cron` statement omitted; the schedule definitions were recorded but not started by cron. The driver invoked expiry, health and push on their local cadence. Daily cleanup and the checked-in hosted push scheduler were never executed. The original migrations and application source were untouched.
- The harness loaded the existing worker body under Node using a local Supabase client facade and a Deno shim. It redirected only the two expected Expo paths to the loopback stub and rejected redirects and other paths. A synthetic send and an already eligible synthetic receipt both passed the preflight. A wrong-recipient counter was checked against synthetic token ownership. This setup exercises worker logic and PostgreSQL RPCs, separate from Supabase Auth, PostgREST pooling, Realtime delivery, Deno deployment and native push.
- No hosted requests, notifications, payments, real student data, resets, drops, cleanup deletions, migrations to shared systems, or Git writes occurred. The local schema, fixture and evidence were preserved.

## Reproduction

The Windows staging directory is `artifacts/phase45-hb260a`. It contains `bootstrap.sql` (test-only schema stand-ins), `run.mjs` (driver, observer, scheduler, authenticated facade and stub), and `summarize.py`. They are local run artifacts outside the app code. To reproduce, use a fresh container, new run/database marker, JWT audience and fixture prefix and adjust the script accordingly. Keep the archive or copies of the original evidence. Do not replay a stateful stage against the preserved run.

```powershell
# In a dedicated test instance created with --network none --pull never.
docker inspect hb45-hb260a --format '{{.HostConfig.NetworkMode}} {{json .NetworkSettings.Ports}} {{.HostConfig.Privileged}}'
docker exec hb45-hb260a /usr/local/bin/hbnode /tmp/hb-run.mjs preflight
docker exec hb45-hb260a /usr/local/bin/hbnode /tmp/hb-run.mjs baseline
# With the baseline gate passed, run the boundary canaries and then the focused comparison.
docker exec hb45-hb260a /usr/local/bin/hbnode /tmp/hb-run.mjs baseline-canaries
docker exec hb45-hb260a /usr/local/bin/hbnode /tmp/hb-run.mjs focus
# Evidence collection is read-only.
docker cp hb45-hb260a:/tmp/hb45-evidence.ndjson artifacts/phase45-hb260a/evidence.ndjson
python artifacts/phase45-hb260a/summarize.py artifacts/phase45-hb260a/evidence.ndjson
```

Use the PostgreSQL connection name for the relevant operation to correlate the evidence with local server lock logs. The timing recorded by the facade is distinct from PostgreSQL's nested statement counters and includes per-request session setup in the HTTP measurement. VM resource samples include other VM activity. They are not a per-query resource profile.

## Stage disposition

| Stage | Result |
| --- | --- |
| Preflight | Passed. Network isolation, database/run marker and token audience checks passed. The stub saw one send and one receipt query. |
| Baseline | Two complete 12-minute replays with two minutes of warm-up and ten minutes measured per replay. Stock, expected outsider-chat denials and healthy push passed on the observed fixture. Pre-aged deadline canaries passed independently. |
| Focused locks and deadline | **Correctness stop.** A seller accepted a request after its original deadline when the global marketplace lock delayed the transaction. The health/moderation comparison also established that the two operations block one another on the shared lock. |
| Normal pilot | Not run after the deadline gate failed. No realistic-concurrency or Realtime-enabled comparison. |
| Meal-time peak | Not run after the deadline gate failed. No busy-hostel versus spread-hostel measurement. |
| Contention and deadline | The focused two-session deadline probe ran. The separate many-buyer, limited-stock and inventory-edit stage was not started. |
| Recovery | Healthy baseline queue drain ran. The faulted backlog, timeout, retry and overlapping-worker scenarios were not started. |
| Isolation | Baseline included protected feed results and expected outsider-chat denials. The full multi-hostel, role-revocation and announcement isolation workload was not started. |
| Endurance | Not eligible because the previous correctness gates did not all pass. |

Two earlier harness errors stopped their respective attempts. The first baseline attempt sent an invalid detail collection name and received SQLSTATE `P0001`; it stopped before the first mutation and was excluded from performance statistics. An initial canary attempt stopped while parsing a read-only JSON ledger result split over lines. The harness serialized that result compactly and retried from the same fixture before any canary writes. No safety guard failed, and no other unexpected SQLSTATE or deadlock was recorded. The focused run stopped arrivals upon the first late acceptance and launched no workers afterward.

## Baseline measurements

One foreground action every five seconds, with buyer and seller on distinct authenticated PostgreSQL sessions and a separate worker path. Each replay offered and achieved 144 actions in approximately 720 seconds, or 0.20 actions/s. Warm-up contributed 24 actions per replay. The reported 240 steady samples include 16 expected outsider-chat denials. Successful checkout and moderation paths used the normal SQL functions behind the facade. The fixture used two shared listings with prefixed orders in each replay. History accumulated between replays, so the two replays compare repeated workload shape rather than identical cache and data state.

Latencies use nearest rank. All p95/p99 figures below are sparse observations. In particular, every reported p99 is the sample maximum. `SQL` covers the database function call and materialization, while `HTTP` includes local transport and the fresh database connection. Per-command snapshot and commit times could not be separated reliably from nested statement counters. The snapshot row measures the standalone RPC. The initial startup samples and per-connection overhead do not establish cold disk-cache latency.

| Operation | n | HTTP p50 / p95 / p99 ms | SQL p50 / p95 / p99 ms | HTTP median replay 1 / 2 ms |
| --- | ---: | ---: | ---: | ---: |
| Accept | 30 | 106.5 / 174.2 / 250.4 | 23.8 / 42.8 / 58.6 | 102.6 / 112.6 |
| Analytics | 16 | 52.3 / 110.0 / 110.0 | 8.0 / 52.0 / 52.0 | 56.2 / 50.2 |
| Cancel | 16 | 97.5 / 111.6 / 111.6 | 21.5 / 68.0 / 68.0 | 100.6 / 97.5 |
| Chat | 14 | 111.5 / 169.0 / 169.0 | 24.7 / 81.7 / 81.7 | 112.6 / 111.5 |
| Complete | 16 | 96.2 / 117.5 / 117.5 | 22.2 / 37.8 / 37.8 | 89.5 / 108.6 |
| Detail | 14 | 48.0 / 89.7 / 89.7 | 1.3 / 2.8 / 2.8 | 51.0 / 48.0 |
| Feed | 14 | 49.8 / 211.9 / 211.9 | 6.6 / 49.7 / 49.7 | 49.8 / 67.3 |
| History | 16 | 46.7 / 75.3 / 75.3 | 3.7 / 5.0 / 5.0 | 44.0 / 52.0 |
| Moderation queue | 16 | 48.7 / 80.3 / 80.3 | 3.7 / 4.9 / 4.9 | 48.2 / 48.7 |
| Outsider chat denial | 16 | 47.6 / 218.5 / 218.5 | 4.8 / 14.7 / 14.7 | 49.4 / 47.8 |
| Recommendations | 14 | 50.1 / 180.5 / 180.5 | 4.2 / 10.1 / 10.1 | 44.0 / 57.7 |
| Request | 30 | 103.5 / 121.1 / 124.6 | 25.5 / 60.1 / 68.6 | 101.7 / 103.6 |
| Search/sort | 14 | 46.6 / 76.6 / 76.6 | 3.6 / 4.9 / 4.9 | 47.1 / 46.6 |
| Snapshot | 14 | 61.2 / 91.9 / 91.9 | 18.3 / 43.0 / 43.0 | 57.4 / 63.5 |

- **Resource samples:** The 24-minute window added 17 PostgreSQL block reads and 938,369 shared-buffer hits, with zero temp-byte and deadlock increments. Approximate VM CPU busy was 0.9%. The periodic observer saw one active connection, its own, at the sample points between operations. That sampling did not measure the high-water connection count or short row-lock waits. The focused probe independently observed a blocker, a blocked session and an observer.
- **Stock, duplicates and privacy:** 18 completed and 18 cancelled orders, with 72 line rows and no unfinished baseline orders. Both listings went from 80 to 62 units. The expected stock changes reconciled at each completion and cancellation. No duplicate notification/token rows or wrong-recipient stub sends were found. The outsider attempts in the tested chat case were rejected.
- **Queue:** 22 scheduled healthy worker turns sent 136 jobs to the stub (median turn 752 ms, maximum 1,295 ms, including expiry scheduling and the local shim). The periodic eligible backlog peaked at eight, with the oldest unsent job observed at 55.2 seconds. Settled chat and order maximum ages before the final drain were 110.5 and 120.4 seconds across the two replays, including the replay boundary. Attempts never exceeded one on that ledger. The last eight eligible jobs settled in 1.76 seconds in a one-off healthy drain. This is one batch observation, with no forced outage or sustainable recovery measurement.
- **Pre-aged boundary canaries:** One pending request expired and one accepted order was cancelled by the expiry pass. A second pass processed zero. Stock returned to its prior values and subsequent pickup completion was rejected. These were pre-aged synthetic rows, without waiting for their full natural deadlines.

## Focused comparisons and stop

| Comparison | Immediate control | Contended result |
| --- | --- | --- |
| Scoped moderator adds a note during a held health-scan transaction | 51.3 ms loopback HTTP, 6.8 ms SQL | 2,018.2 ms HTTP, 1,968.4 ms SQL. PostgreSQL logged 1,963.0 ms waiting on key `721344902`. A deliberate two-second hold kept the health transaction open to expose blocking. Both note writes succeeded. This measures contention under an artificial hold rather than normal scan duration. |
| Seller accepts before the request deadline versus waiting across it | 59.6 ms HTTP, 19.2 ms SQL, accepted with the recorded 1,800-second pickup window | 6,078.7 ms HTTP, 5,985.6 ms SQL. PostgreSQL logged 5,956.6 ms on key `721344901`. The request was accepted after the original deadline. |

The blocked transaction started at **11:38:41.631 UTC** and the request was due at **11:38:45.488 UTC**. The blocker still held the lock at **11:38:47.590 UTC**. The request was then observed as accepted, with `accepted_at` equal to its earlier transaction start. Both stock rows decreased by one for the accepted fixture. This was a deadline violation, with no stock oversell or deadlock observed in this trial. The two comparisons each used one control and one contended operation; no percentiles or reproducibility claims are drawn from them.

The sanitized event stream and filtered PostgreSQL lock logs remain in `artifacts/phase45-hb260a/evidence.ndjson` and `artifacts/phase45-hb260a/lock-events.txt`. The isolated database still contains the accepted race order and its queued synthetic events. No driver, worker or scheduler remained running at the final process check.
