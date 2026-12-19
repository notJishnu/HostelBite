# Release operations

Owner: Jishnu (confirmed 8 December 2026). Local implementation only; no separate hosted staging project exists. No changes in this work deploy a backend or send an incident notification.

## PR checks and staging

`.github/workflows/checks.yml` runs Node 24, a clean locked install, typechecking, the regular test suite, isolated PostgreSQL tests, and Android/web exports. PR execution has read-only repository permissions and no deployment credentials. The PostgreSQL image is downloaded before the harness disables container networking.

After this workflow is pushed and passes, configure a GitHub ruleset for `main` requiring **Typecheck, tests, and bundles**, an up-to-date branch, review, and no routine bypass. A workflow file alone cannot enforce merges. Repository rules have not been changed from this local checkout.

Staging needs a separate Supabase project and separate Expo environment. Never point a staging build at the existing hosted project. Create the project, configure synthetic accounts, private storage, OAuth redirects, worker secret and disabled real notifications, then reconcile/apply migrations in order. Do not replay `deploy-initial.sql` against an existing database. Verify 018–025 through the migration ledger **and** installed function definitions, RLS/grants, scheduler jobs, and Edge Function versions. Exercise two hostels, revoked staff, pending/accepted orders, private photos, support, membership and retry behavior. Install an APK from that environment for native acceptance. Promote only the validated migration/function versions.

The existing anonymous hosted boundary script passed on 8 December. That establishes rejection of unauthenticated requests only. It cannot establish migration versions, scheduler health, staff access, notification delivery or native acceptance. No hosted rollout is asserted.

## Backup and restore

Supabase database backups do not include Storage object bytes. See [Supabase backup documentation](https://supabase.com/docs/guides/platform/backups). Preserve both a database backup and a separately inventoried copy of `listing-photos`; metadata alone is insufficient.

Before release, configure encrypted off-site backups under the owner's account, with a separate recovery credential and retention policy. Proposed pilot targets, awaiting operational setup: daily backup, 24-hour recovery point, four-hour recovery time, 30 daily copies. Confirm the project's actual plan and backup availability rather than assuming it provides these targets. Do not put service-role credentials, dumps or photos in GitHub artifacts or this repository.

Capture schema, data, policies, grants, migration history, Auth users/identities and custom roles with a supported Supabase backup workflow. Capture a Storage inventory with path, length, content type and SHA-256, and download every referenced object. Quiesce writes during a coordinated snapshot or reconcile changes after the initial copy. Record backup timestamps and checksums. Encrypt copies off-site and test decryptability with recovery credentials.

Restore into a fresh isolated project with outgoing notifications and scheduled production endpoints disabled. Verify row counts and checksums, order/line/profile relationships, Auth identity ownership and actual sign-in, private bucket policies, and photo hashes. Fetch restored photos as the owner and an eligible student; prove unrelated users cannot fetch them. Measure elapsed recovery time and record the newest restored event. Never overwrite production to perform this drill.

The checked-in PostgreSQL suite proves a **local logical restore** of synthetic records, Auth relationships and photo metadata into a newly created database. A separate local archive restores a synthetic photo with matching SHA-256. Managed Auth sign-in, actual product Storage objects, off-site encryption, backup scheduling and production recovery time remain external acceptance gates.

## Monitoring and response

Jishnu owns deadline/inventory failures, failed backups, worker failures, privacy failures and crash alerts. Until a secondary owner is nominated there is no failover contact. Use the existing health scan/admin alerts for queue age, expiry and coarse app faults. Inspect worker schedule history as well as successful HTTP responses.

`mobile/scripts/incident-check.mjs` is an external-runner boundary probe. The owner selected the existing admin inbox, `jishnuguha121@gmail.com`. `mobile/incident.env.example` records this choice. Configure `HB_MONITOR_URL`, `HB_MONITOR_PUBLIC_KEY`, `HB_INCIDENT_EMAIL_TO`, `HB_INCIDENT_EMAIL_FROM`, `HB_SMTP_HOST`, and `HB_SMTP_PORT` as runner variables, and `HB_SMTP_USER`/`HB_SMTP_PASSWORD` as secrets. SMTP requires certificate-verified TLS on port 465 or STARTTLS on 587. Reports contain only allowed operation names and status codes; offline tests inject a mail transport and send no email.

The prepared `.github/workflows/incident-monitor.yml` runs every 15 minutes only after repository variable `HB_MONITOR_ENABLED` is explicitly set to `true`. Configure the variables/secrets, verify a manual run and delivery, then enable it. No SMTP credentials, workflow activation or real deliveries have been configured here. The webhook alternative remains supported for another runner. Alert separately on runner failure or missing heartbeat. The probe's 401 checks do not prove authenticated service health; add an isolated synthetic canary before wider release. Repeated failures currently produce repeated alerts; use provider grouping/deduplication.

The local [encrypted bundle tool](BACKUP_BUNDLES.md) packages previously exported dumps, roles and photo files and verifies extraction without overwriting files. It does not schedule exports or upload backups. The [load follow-up](LOCAL_LOAD_FOLLOWUP.md) records the passed short gate and failed endurance attempts; the manual-only endurance workflow is prepared but has not run remotely.

For critical incidents: stop new ordering in the affected hostel, preserve sanitized evidence, check inventory and order invariants, repair with a reviewed forward migration, and verify before reopening. Do not delete orders or manually reverse stock to conceal an invariant failure. For notification outages, restore the worker and observe eligible backlog drain without resetting lease/retry rows. Record detection, acknowledgement, containment and recovery times.

Native crash reporting requires a configured destination, a new native build, symbol upload and a deliberate test crash on a test device. A JavaScript export does not prove native crash capture. Keep monitoring disabled in demo builds. Do not attach student identity, chat, tickets, tokens or photos to reports.

Set `EXPO_PUBLIC_SENTRY_DSN` and a release environment, plus `SENTRY_ORG`, `SENTRY_PROJECT` and secret `SENTRY_AUTH_TOKEN` in the native build environment. The token must never be an `EXPO_PUBLIC_` variable. The SDK and Expo plugin are installed locally; initialization/plugin activation are conditional on the DSN and disabled for demo mode. See [Expo's Sentry guide](https://docs.expo.dev/guides/using-sentry/). JavaScript events strip identity, request, extra, breadcrumb and exception-message data. Native crashes bypass the JavaScript filter, so review an actual native test event before activation; screenshots, view hierarchy, replay and automatic PII are disabled.

For an Android crash delivery drill, configure the Sentry variables in the Expo `preview` environment and run `eas build --platform android --profile crash-test` from `mobile`. The resulting `com.hostelbite.crashtest` APK installs alongside HostelBite and opens directly to the test screen without an account. On the realme, tap **Trigger native test crash**, confirm, and reopen the test app after Android closes it. Check Sentry for the corresponding native fatal event in the `native-crash-test` environment and record its event ID, release, and readable native stack. The app's previous-crash indicator verifies local detection. The dashboard event verifies delivery. The regular preview and production profiles use the marketplace app and omit the crash-test screen.

The staging EAS profile requires `HB_STAGING_PROJECT_REF` and a public URL that exactly matches it; it refuses the existing hosted project. The `preview` EAS environment may already contain the existing backend, so the guard must remain in place until separate staging variables are configured.
