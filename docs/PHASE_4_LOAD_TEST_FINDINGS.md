# Phase 4.5 local load test findings

8 December 2026. Run `hb260a`. [Execution, measurements and stage disposition](PHASE_4_LOAD_TEST_RESULTS.md)

Follow-up: [order deadline correction and regression checks](ORDER_DEADLINE_FIX.md) documents migration 022. The results below describe the original pre-fix run; its capacity and recovery stages have not been rerun by the targeted correction.

## Findings

1. **Request acceptance can cross the deadline while waiting for the marketplace lock.** The independent seller session waited 5,956.6 ms on advisory key `721344901`. The blocker still held the lock 2.10 seconds after the request deadline. The acceptance succeeded and wrote the earlier transaction-start time into `accepted_at`. The stored pickup interval was 30 minutes from that earlier timestamp. The no-blocker control accepted in 59.6 ms HTTP, with the expected pickup interval. This reproduces a correctness failure in the local database. The source uses `now()` in acceptance and expiry checks under the transaction lock, consistent with the recorded timestamp. The focused stage stopped at the first late acceptance and left the fixture unchanged afterward. [Current command wrapper](../supabase/migrations/202612040016_review_submission_state.sql) · [Order acceptance](../supabase/migrations/202612010002_commands.sql)
2. **Health monitoring and moderation share a blocking lock.** With a deliberate two-second hold around the health transaction, PostgreSQL recorded 1,963.0 ms of moderation wait on advisory key `721344902`. The matched moderator note took 51.3 ms HTTP, compared with 2,018.2 ms while contended. Both responses succeeded. This demonstrates the lock dependency, with one sample per condition and no evidence of ordinary health scan latency or a deadlock. [Health scan](../supabase/migrations/202612040011_operational_monitoring.sql) · [Moderation lock](../supabase/migrations/202612080021_campus_moderation.sql)
3. **Snapshot growth was visible even at low traffic.** The two replays each kept up with 0.20 offered actions/s. The standalone snapshot grew from about 1.9 KB to 27.8 KB as fixture history accumulated. The two-listing feed stayed near 0.48 KB. A request response reached 28.4 KB. These are local facade sizes, and the result does not establish higher concurrency behavior or production payload sizes.
4. **The baseline reconciled, but the broader safety matrix remains untested.** All 288 scheduled foreground actions completed in the two successful replays. Expected outsider-chat denials held. The 18 completions and 18 cancellations reconciled with stock and all baseline orders were terminal. The provider stub observed no wrong-recipient send and the final healthy drain settled eight queued jobs. Multiple-buyer contention, busy/spread-hostel comparison, Realtime fan-out, worker overlap, full isolation, and endurance were skipped after the correctness stop.

## What this environment can establish

Real PostgreSQL sessions can establish advisory-lock behavior, server authorization, order and stock state, and the observed RPC timings for the synthetic workload. The local worker shim can establish routing, settlement and deduplication behavior against the stub. The loopback facade opens one PostgreSQL session per request and measures its own overhead. It cannot establish Supabase connection-pool behavior, hosted capacity, campus readiness, Realtime amplification, native delivery or Expo performance.

## Capacity interpretation

A low-traffic reference is useful for comparing the same endpoint and data shape again. It gives no defensible normal-pilot or peak threshold without a documented workload, stable measurements and approved workflow budgets. Sparse tail percentiles are exploratory. Historical PGlite timings remain a separate measurement surface.

## Review before another run

1. Review how request acceptance, pickup actions and expiry should evaluate deadlines after waiting for locks. Add clock-crossing regression cases with real PostgreSQL sessions for pending acceptance and accepted pickup completion. Check that any subsequent fix preserves atomic reservation and idempotency before repeating the focused stage on a fresh isolated database.
2. Establish the pilot action mix using documented estimates or approved aggregate counts, then agree workflow latency budgets and use the measured baseline to set acceptance bands. Treat the application’s 30-second deadline as a failure boundary.
3. Repeat the health/moderation control with ordinary scans over measured fixture sizes to separate inherent lock coupling from the deliberate hold. A distinct lock namespace can be evaluated separately after review. No lock key or rule changed in this run.
4. Validate an egress-denied local Auth/HTTP/Realtime stack for the planned busy-versus-spread and Realtime-versus-controlled comparisons. Use the existing local push stub for the planned overlap and backlog probes. Run the remaining stages only after the preceding correctness gates pass. Phase 4.6 remains outside this run.
