# Phase 6 endurance and recovery plan

12 December 2026. Preparation only. Neither an endurance workload nor a backup operation ran during this phase.

## Endurance evidence and failure analysis

The [load follow-up](LOCAL_LOAD_FOLLOWUP.md) records a passed three-minute synthetic gate with 1,984 operations, 1,728 simulated settlements and final backlog zero. It also records unsuccessful 7,200-second attempts. The first launcher had a Windows selector quoting error and ran no load workload. Run bd97988a stopped with a SQL timeout after an approximately 47-minute apparent snapshot delay and runtime restart. Run 90fd65c9 recorded a 41,487 ms event-loop gap at its last complete 1,005-second window. Run a8144752 recorded a 508,534 ms gap and SQL timeout, with the last complete window at 600 seconds. The precise environmental cause was not isolated. Zero invariants at the last good window cannot certify the remainder of any run.

The checked-in driver samples its event loop every 250 ms, fails at a gap of five seconds and rejects offered-schedule lag of 30 seconds. SQL sessions retain the existing 60-second timeout. Keep those assertions, stock/authorization checks and final reconciliation intact. The harness settles concurrent tasks before saving failure evidence. Any missing final report, interrupted runner, stall or timeout fails or invalidates acceptance.

## Reliable execution checklist

- [ ] Select an exact candidate commit and an uninterrupted dedicated runner. Record OS, Node, Docker/context, image digest, CPU/memory and power/session settings. Allow sufficient time for setup plus two full hours and teardown.
- [ ] Install locked dependencies and cache PostgreSQL before network isolation. Confirm the harness guard rejects remote contexts/overrides, uses Unix sockets and verifies the fresh test database marker. Preserve the old hb260a reproduction fixture.
- [ ] Run the short local gate first on the same runner. Review resource availability and sample timestamp continuity before the long run.
- [ ] On Windows use `./scripts/load-test.ps1 -DurationSeconds 7200` from mobile; it requests temporary keep-awake and restores its state. A prepared manual GitHub endurance workflow provides a separate runner with a 150-minute job cap and always-upload evidence. Owner authorization is needed to launch it. Do not run either command in this preparation phase.
- [ ] Use the existing exploratory eight-to-sixteen-pair model, two hostels, outage and three synthetic worker sessions. Report its assumptions; it is not a campus capacity target. Preserve offered-schedule timing, percentiles/sample counts, database waits, queue age, retries and invariant counts.
- [ ] Require a complete 7,200-second valid measurement window, natural pending and pickup expiry canaries, final stock/order/recipient reconciliation, no deadlocks and eligible queue drain. Verify evidence includes no hidden omitted windows or stalled interval.
- [ ] Keep a supervisor independent of the interactive chat runtime. Preserve stdout, exit status and synthetic JSON evidence with commit/image identity. Capture resource and sleep/restart evidence if a guard fires. Stop arrivals first and preserve diagnostics; do not inflate timeouts, alter dates or weaken assertions.
- [ ] Have a second reviewer inspect the complete artifact. Label failed runs and sparse percentiles accurately. Hosted Auth, HTTP pool, Realtime and Expo delivery remain separate acceptance tasks.

Source inspection covered [driver](../mobile/tests/load.postgres.test.mjs), [keep-awake wrapper](../mobile/scripts/load-test.ps1) and [workflow](../.github/workflows/endurance.yml).

## Recovery drill preparation

Local [backup bundle documentation](BACKUP_BUNDLES.md) and scripts package existing exports, stream AES-256-GCM encryption and authenticate hashes. They do not perform production export, off-site upload or managed restore. New output directories and exclusive writes protect existing files; manifest.enc is written last and RESTORE_COMPLETE.json only after successful extraction.

- [ ] Owner approves scope, recovery operator and isolated destination. Record actual backup availability and platform constraints. Daily exports, 24-hour RPO, four-hour RTO and 30 daily copies are proposed targets in operations documentation, pending owner acceptance.
- [ ] Design a consistent database/Auth/roles/migration snapshot and a separately inventoried private Storage object export. Coordinate write quiescence or reconcile changes between exports. Preserve paths, sizes, hashes and snapshot timestamps.
- [ ] Generate or retrieve the intended 32-byte encryption key from the owner's secret manager. Store separately recoverable escrow under an independent custodian. Keep keys out of command arguments, Git, manifests and backup destinations.
- [ ] Encrypt into a new protected local directory using the existing bundle tool after exports are authorized and available. Preserve source exports securely. Verify manifest completion and archive inventory before off-site transfer.
- [ ] Use an owner-controlled encrypted off-site destination, access restrictions and retention policy. Verify transfer checksums and retrieval; test recovery using escrow rather than only the primary operator's active session.
- [ ] Restore into a fresh isolated destination with outgoing notifications disabled and production scheduler endpoints excluded. Review roles before applying them. Never overwrite production for the drill.
- [ ] Verify decrypt/tamper handling, database relationships/counts and newest recoverable event, Auth user/identity ownership and actual managed sign-in. Restore Storage bytes with original keys, compare hashes and prove private access for owner/eligible student and denial for outsiders.
- [ ] Record export age/RPO, elapsed recovery/RTO, failed steps, reviewer and backup/escrow locations without secrets. Verify the future schedule and an alert for missed backups, and assign a backup recovery operator.

No production export, upload or managed restore is authorized by this preparation document. Synthetic restore evidence establishes local mechanics only. Owner approval and access are required before operational changes. [Release operations](RELEASE_OPERATIONS.md)
