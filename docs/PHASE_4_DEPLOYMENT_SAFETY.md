# Phase 4 deployment safety

12 December 2026. Read Phase 1–3 reports before implementation. Existing work was preserved.

The bundle tool now requires an explicit mode and exact --from/--to version endpoints. Preview and loopback serve modes build SQL in memory. Generation additionally requires --fresh-database and --output with a simple new SQL filename. Output is confined to the ignored artifacts/deployment directory, refuses symlink redirection and uses exclusive creation. The tracked historical 001–005 bundle remains intact. The tool prepares SQL for review; migration range selection does not prove that replay is appropriate.

Example local preview:

```powershell
node supabase/prepare-deployment.mjs --preview --from 202612010001 --to 202612010005
```

Generation uses the same range plus --generate instead of --preview and --fresh-database --output fresh.sql. Existing output names fail.

The PostgreSQL harness now rejects Docker environment overrides and remote context endpoints, explicitly uses /var/run/postgresql, and checks database name, unique test marker and Unix socket identity before migration loading. Existing network-none and unprivileged checks and regression assertions remain. PostgreSQL utilities in the restore path also receive the socket argument.

Offline verification: `node --test tests/deploymentSafety.test.mjs` from mobile passed 2 tests, zero failures/skips. They exercise missing intent/range, forbidden output, preview/generation separation, exclusive writes, historical preservation and local Docker/database guard rejection. No database suite or migration was run in this phase. Real PostgreSQL integration of the new guard remains to be rerun when migration execution in a disposable database is authorized.

## Owner release gates

| Gate | Required evidence | Status |
|---|---|---|
| Hosted parity | Owner catalog/ledger evidence, eight RPC grants/exposure, 022 and 025 body comparisons | Pending |
| GitHub protection | Required Typecheck, tests, and bundles check, up-to-date review and enforced main rules | Unverified |
| Endurance | Uninterrupted two-hour run with invariants, queue drain and resource evidence | No passing result |
| Backup and restore | Encrypted off-site DB/Auth and Storage recovery drill with checksums and measured recovery | Pending |
| Monitoring | Activated schedules, external alert delivery and failure heartbeat | Pending |
| Android | Installed candidate, retained sign-in, recipient-aware push and accepted crash report | Pending |
| Support ownership | Named primary and backup, escalation and response responsibility | Primary recorded as Jishnu; backup pending confirmation |

Use the [hosted comparison template](HOSTED_SUPABASE_COMPARISON_RESULTS.md) with the existing owner checklist. The local candidate is ready for owner-led read-only hosted verification. Public release remains held until the gates are evidenced.

Changed this phase: supabase/prepare-deployment.mjs; mobile/tests/orderDeadline.postgres.test.mjs; mobile/tests/postgresIsolation.mjs; mobile/tests/deploymentSafety.test.mjs; this document; docs/HOSTED_SUPABASE_COMPARISON_RESULTS.md. Dependency manifests and existing untracked reports were preserved. No production access, deployment, commit or push occurred.
