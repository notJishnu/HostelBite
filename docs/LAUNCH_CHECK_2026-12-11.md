# Launch verification — 11 December 2026

Release candidate: `b2fa7e31a3b58306690807b1bbe1a15a90ad144b`, matching GitHub `main`. **Not ready for public launch.** The owner requested all checks possible without privileged service access or an Android device.

## CI and merge enforcement

[GitHub PR checks](https://github.com/notJishnu/HostelBite/actions/runs/48371792935) completed successfully for this exact commit. Individual steps confirm clean installation, typechecking, regular tests, PostgreSQL regressions, the three-minute load gate, Android/web exports, and the isolated browser fixture all passed. This verifies remote CI execution, not a native installation or hosted rollout.

The GitHub branch API reports `main.protected=false`, protection disabled and no required status checks. A separate ruleset-list request hit the unauthenticated API rate limit, so rulesets could not be independently inspected. **Required merge enforcement is not verified.** An authenticated repository administrator must require `Typecheck, tests, and bundles` and verify the rule applies to `main`.

## Fresh local verification

- Typechecking: passed.
- Regular tests: **78/78 passed**.
- Independent-session PostgreSQL regressions: **8/8 passed**, loading migrations through 025. Includes lock deadlines, competing buyers, overlapping workers and synthetic backup restoration.
- Browser fixture: passed, including the membership decision's hostel/request revision, support assignment, response and escalation. All backend traffic was mocked.
- Current npm audit: **zero reported vulnerabilities** across 603 dependencies. This is advisory-database evidence, not a full security certification.
- Two-hour endurance: **failed/invalid**, run `a8144752`. The saved evidence reports 121 completed rounds, 7,376 operations, 6,432 simulated notification settlements and peak backlog 336. The last complete window at 600 seconds had zero backlog, invariant failures, active cohort orders and deadlocks. A **508,534 ms event-loop gap** and subsequent SQL timeout invalidated the run. The tool runtime was also replaced. This does not isolate a database defect or prove either natural expiry milestone; it is not a capacity or endurance pass. Evidence: `mobile/artifacts/load/a8144752.json` (ignored local synthetic artifact). Use the prepared manual endurance workflow on an uninterrupted runner; launching it requires authenticated GitHub access.

## Hosted boundary check — failed for newer APIs

The original 13 probes returned the expected HTTP 401, including both Edge Functions and the existing snapshot/detail/monitoring APIs. The expanded script now checks the newer release endpoints rather than stopping at the earlier feature set.

These eight endpoints returned HTTP **404 / PGRST202**:

- `hb_announcements_v1`
- `hb_admin_analytics_v1`
- `hb_admin_analytics_hostels_v1`
- `hb_moderation_access_v1`
- `hb_moderation_queue_v1`
- `hb_support_v1`
- `hb_membership_v1`
- `hb_food_info_v1`

The expected RPC signatures were not resolved by the hosted API. This does not establish the installed migration history: missing definitions, exposure/grant configuration or an outdated schema cache require authenticated inspection. Do not assume the migrations are installed, blindly replay them, or treat 404 as a passing authorization test. Inspect migration history and installed definitions for 018–025, reconcile differences, verify workers/schedulers, then repeat authenticated two-hostel and anonymous acceptance. The local deadline fix is not proven deployed by these probes.

## Alerts, backups and native acceptance

[The latest inspected incident-monitor run](https://github.com/notJishnu/HostelBite/actions/runs/48741853982) was **skipped**, as were the other inspected scheduled runs. The external alert runner is not active. Configure SMTP variables/secrets for the selected admin inbox, verify actual delivery and enable the runner. No email was sent by these checks.

Encrypted local recovery and synthetic database/photo tests pass. Production exports, an off-site destination, backup scheduling, key recovery and managed Auth/Storage restoration have not been verified. See [backup bundles](BACKUP_BUNDLES.md).

No separate staging project or Android test device is available. Native sign-in, notification delivery, symbolicated crash capture and installed-build acceptance remain unperformed. No deployment, repository-rule change, SMTP activation or production backup was attempted without the required access.

The prior approval usage-limit failure is no longer the blocker: Docker, browser and read-only network checks succeeded in this session. The remaining external dependencies are an uninterrupted endurance runner, authenticated service access, configured destinations and native hardware.
