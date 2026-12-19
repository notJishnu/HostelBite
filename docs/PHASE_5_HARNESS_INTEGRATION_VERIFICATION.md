# Phase 5 harness integration verification

12 December 2026. **PASS** for local PostgreSQL harness integration at commit `274fd576e2c63dc34798dd7823fae16ad465df10`. The working tree was clean before execution.

## Isolation evidence

Reviewed `mobile/tests/postgresIsolation.mjs` and `mobile/tests/orderDeadline.postgres.test.mjs`. The guard rejects Docker environment overrides and context endpoints other than local Unix sockets or Windows named pipes. The active context was `desktop-linux`, pointing to `npipe:////./pipe/dockerDesktopLinuxEngine`. No Docker overrides or deadline-baseline override were set. Docker Engine reported 29.8.0.

The cached `postgres:17` image resolved to SHA-256 `47f917f7409eacd22fc5dfb1dee634e1b55cf0c01d1a7eb701be2227a03e0641`. The suite creates a new random container with pull disabled, no network, no published ports and no privileged mode. The setup checks those properties before loading migration SQL, then verifies the database name, unique marker and Unix socket connection.

During execution, independent read-only inspection returned:

```text
Container: hb-deadline-620e4637
NetworkMode: none
Published ports: {}
Privileged: false
Database: hostelbite_deadline_test
Marker: hb-deadline-620e4637
inet_server_addr() IS NULL: true
PostgreSQL: 17.9 Debian, Linux amd64
```

All psql sessions explicitly use `-h /var/run/postgresql` inside that container. The docker utility wrapper supplies the same socket for dump, restore and database creation. There is no production URL, Supabase credential, external database address or HTTP fetch path in either inspected source file. Host connection environment variables are not supplied to container clients. The isolated container cannot route to an external database under this configuration.

## Execution and results

From `D:/hostelbite/mobile`:

```powershell
npm run test:deadlines:postgres
```

**12 passed, 0 failed, 0 cancelled, 0 skipped**, duration **55,001.5 ms**. Cases covered both command versions crossing a deadline, expiry after lock wait, inventory/order row waits, late cancellation, timely acceptance and replay, competing stock reservations, expiry/action ordering, lost-response replay, membership revisions/concurrent decisions, push lease exclusivity and a synthetic logical restore.

From the repository root:

```powershell
node --test mobile/tests/deploymentSafety.test.mjs
```

**2 passed, 0 failed, 0 skipped**, duration **1,360.6 ms**. These include guard rejection for remote/ambiguous Docker settings and incorrect database identity.

The suite applied migration SQL only inside its newly created isolated database, with scheduler registration omitted. Synthetic Auth, Storage and account records supported the tests. No hosted database, Supabase push, deployment or real notification was involved.

## Cleanup and limits

The teardown closes sessions, then removes only the random container name if this invocation successfully created it. A creation-name collision would fail before the created flag is set. The new container was absent after the test. The full pre-existing container ID/name inventory matched the post-run inventory exactly, demonstrating that other containers were preserved.

Local Docker context checks establish the inspected endpoint configuration. The suite assumes the local daemon and cached image are trusted and the context is not changed during execution. Fake Auth/Storage and disabled external networking do not verify hosted API behavior, actual scheduler delivery or native push.

Only this report was added. No harness fixes were needed. Git commits, pushes, production settings and existing work were untouched. The harness integration gate passes; owner-led hosted verification and the other release gates remain pending.
