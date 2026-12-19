# Hosted Supabase verification — Phase 1

12 December 2026 · Investigation only. Hosted observations below are from the [11 December launch check](LAUNCH_CHECK_2026-12-11.md), not a new hosted run.

## 1. Repository state

- Root `D:/hostelbite`, branch `sayan`, HEAD `424b655132734dfa5c63dfafaf00267b894c6bce`. Local status was six commits ahead of the cached `origin/sayan` tracking ref. No fetch was performed. The pre-existing untracked file was `docs/PHASE_4_5A_DEADLINE_REMEDIATION_PLAN.md`.
- Release candidate `b2fa7e31a3b58306690807b1bbe1a15a90ad144b` is the parent of the checked-out HEAD. The diff updates the boundary script and documentation. Migrations are identical between the two commits.
- The checked-in Supabase config enables `public` and `graphql_public` for local API exposure. Hosted exposure is a separate project setting. The checked-in initial SQL bundle contains 001–005. Running `prepare-deployment.mjs` today would overwrite that bundle with all migration files, regardless of the five-migration label in its HTML. The review script serves SQL locally and includes incremental selections through 017. Push and monitoring configuration are separate SQL scripts that can write scheduler state. None of these scripts ran during the audit. [Supabase config](../supabase/config.toml) · [Bundle generator](../supabase/prepare-deployment.mjs) · [Review server](../supabase/review-update.mjs)

## 2. Migration inventory (018–025)

| Version | File and catalog markers |
|---|---|
| 202612070018 | [Hostel lifecycle](../supabase/migrations/202612070018_hostel_lifecycle.sql). Hostel code/staged fields and uniqueness, active-hostel rules, legacy/V2 snapshots and page/detail/photo rules, command wrapper. |
| 202612070019 | [Announcements](../supabase/migrations/202612070019_hostel_announcements.sql). Private tables and RLS, audience and preferences, authenticated RPCs, service-role fan-out/preflight, push claim and snapshot wrappers. |
| 202612080020 | [Admin analytics](../supabase/migrations/202612080020_admin_analytics.sql). Completion timestamp and recording trigger, report scope and historical backfill, indexes and admin aggregate RPCs. |
| 202612080021 | [Campus moderation](../supabase/migrations/202612080021_campus_moderation.sql). Staff scope/history tables, report workflow and duplicate guards, staff RPCs and another command wrapper. |
| 202612080022 | [Order deadline clock](../supabase/migrations/202612080022_order_deadline_clock.sql). Replaces the shared order handler, cancellation and expiry bodies. No new public RPC signature. |
| 202612080023 | [Support](../supabase/migrations/202612080023_support.sql). Private tickets/events and RLS, role-scoped support RPC and account-deletion scrub trigger. |
| 202612080024 | [Membership and food](../supabase/migrations/202612080024_membership_food.sql). Private membership checks and invalidation, listing pack/best-before fields, authenticated RPCs and food command wrapper. |
| 202612090025 | [Membership review revision](../supabase/migrations/202612090025_membership_review_revision.sql). Replaces the membership RPC in place with hostel and review-revision checks. A working 024 signature cannot prove 025. |

## 3. Hosted migration history

Repository documentation records 001–005 applied together via the SQL Editor, 006–013 deployed in Phase 1, 014–016 deployed in Phase 2, and 017 applied and checked in the dashboard on 5 December. The repo warns that dashboard deployment did not populate the CLI ledger. The per-migration execution logs and current bookkeeping remain unverified. For 018–025 the repository proves source implementation, with no confirmed hosted ledger or catalog results in this audit. [Backend deployment record](BACKEND.md) · [Phase 2](PHASE2.md) · [Phase 3](PHASE3.md)

Authenticated SQL inspection was unavailable. The session had no Supabase connector, configured CLI link or access-token file, database credential in the checked environment, or installed Supabase/psql command. The missing access is a project-owner SQL Editor session or an authorized database connection that can read PostgreSQL catalogs and the migration ledger. An app publishable key or student session cannot substitute for that access.

## 4. RPC verification table

All eight are defined in local source as `public` functions returning `jsonb`, with `SECURITY DEFINER`, an empty search path and execute granted to `authenticated` while public/anonymous execute is revoked. Every hosted catalog existence, overload, effective grant and exposure result remains **unverified**. The recorded hosted result was **404/PGRST202 for each**. Brackets below indicate optional arguments with defaults.

| RPC | Expected named arguments in the release | Expected authorization in SQL |
|---|---|---|
| `hb_announcements_v1` | `[admin_view boolean, before_at timestamptz, before_id uuid]` | Active signed-in profile. Student visibility is audience-scoped. Admin view requires admin. |
| `hb_admin_analytics_v1` | `preset text, [start_day date, end_day date, hostel_id text]` | Team admin with non-deleted profile. |
| `hb_admin_analytics_hostels_v1` | `preset text, [start_day date, end_day date, after_id text, page_size integer]` | Same analytics admin gate. |
| `hb_moderation_access_v1` | No arguments | Authenticated capability lookup. An ordinary user can receive an access-denied capability result without receiving staff data. |
| `hb_moderation_queue_v1` | `[filters jsonb, sort_by text, after_cursor jsonb, page_size integer]` | Team admin or delegated moderator, filtered to authorized hostel scope. |
| `hb_support_v1` | `action text, [payload jsonb]` | Active profile. Own tickets by default, scoped moderator access for staff workflows, admin-only metrics. |
| `hb_membership_v1` | `action text, [payload jsonb]` | Signed-in profile under membership checks. Staff queue and decisions require team admin, with no self-verification. Verify revision and hostel body checks from 025. |
| `hb_food_info_v1` | `action text, [payload jsonb]` | Signed-in profile. Owner/admin or eligible same-hostel read. Save is restricted to an eligible seller. Payload uses `id`. |

The recorded POST bodies use locally valid **top-level** argument names. The food probe sends the wrong nested field, `listingId` instead of `id`. That can affect a dispatched authenticated request, but does not change the PostgreSQL signature or explain PGRST202. For each row, absent catalog signature, signature drift, an unexposed schema, and stale cache remain separate possibilities. Check effective schema usage and execute separately. A function that resolves but denies the caller can return a permission or business-authorization error. PGRST202 alone does not identify an execute-grant problem.

## 5. Migration 022 verification

Local 022 samples `clock_timestamp()` after lock-sensitive work, derives the 15-minute request window from creation and the 30-minute pickup window from acceptance, locks inventory before the final accept check, and takes the expiry cutoff after `private.lock_market()`. The affected signatures are `private.apply_command_phase1(uuid,jsonb)`, `private.cancel_order(text,text)`, and `public.hb_expire_orders()`. Verify complete bodies and the dispatcher chain from both public command versions. A working old command RPC, function name, ledger entry, or body containing the string `clock_timestamp` is insufficient proof. Hosted deployment is **unverified**. [Migration 022](../supabase/migrations/202612080022_order_deadline_clock.sql) · [Local regression record](ORDER_DEADLINE_FIX.md)

## 6. Confirmed issues

- The 11 December probe did not resolve eight newer RPC calls through the hosted Data API. Those checks are release failures rather than passing authorization checks.
- The local food probe has a nested payload mismatch. Local deployment tooling can regenerate an all-migrations initial bundle, which is unsuitable for this existing project.

## 7. Unconfirmed issues

The current hosted migration ledger, actual object parity, effective grants, exposed schema settings, cache contents and deployed deadline fix remain unknown. No new hosted request was sent. Branch protection, endurance, backups, monitoring activation and device acceptance remain separate gates.

## 8. Safe remediation plan

Compare ledger rows, object definitions and migration-specific tables, columns, constraints, indexes, policies, triggers and data backfill effects against the candidate. Classify each version as equivalent, divergent, absent or unknown. A ledger row alone is insufficient in either direction. Reconcile only after owner review and equivalent deployed effects have been independently proven. If definitions and access match, compare hosted Data API settings and authorized nonmutating requests before considering a separately approved cache reload. Validate any required schema correction on isolated staging and obtain approval before changing the hosted project, cache, grants or ledger.

## 9. Exact next commands

The owner should run the following in the intended project's SQL Editor. These queries read metadata only. Do not paste function bodies, connection strings or tokens into the chat. Compare hashes and inspect selected bodies privately if hashes differ. Formatting can change hashes, so compare SQL behavior and signatures as well.

```sql
begin read only;
select to_regclass('supabase_migrations.schema_migrations') as ledger_relation;
select current_setting('pgrst.db_schemas', true) as session_schema_hint,
       current_setting('pgrst.db_extra_search_path', true) as session_path_hint;
commit;
```

If the ledger relation exists, list its versions without dumping stored SQL.

```sql
begin read only;
select version from supabase_migrations.schema_migrations order by version;
commit;
```

Run this inventory for all overloads and schemas. An empty result for a particular name must be compared against the expected table above. SQL Editor session settings do not establish the running API configuration or cache state.

```sql
begin read only;
select n.nspname as schema_name, p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_function_arguments(p.oid) as args_with_defaults,
       pg_get_function_result(p.oid) as returns,
       p.prosecdef as security_definer,
       array(select setting from unnest(p.proconfig) as cfg(setting)
             where setting like 'search_path=%') as search_path_settings,
       has_schema_privilege('anon', n.oid, 'USAGE') as anon_schema_usage,
       has_schema_privilege('authenticated', n.oid, 'USAGE') as auth_schema_usage,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute,
       md5(pg_get_functiondef(p.oid)) as definition_md5
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where p.prokind='f' and p.proname in (
  'hb_announcements_v1','hb_admin_analytics_v1','hb_admin_analytics_hostels_v1',
  'hb_moderation_access_v1','hb_moderation_queue_v1','hb_support_v1',
  'hb_membership_v1','hb_food_info_v1','apply_command_phase1','cancel_order',
  'hb_expire_orders','hb_command','hb_command_v2','apply_command',
  'apply_command_before_food','apply_command_before_moderation','apply_command_phase3'
)
order by p.proname,n.nspname,identity_args;
commit;
```

For private inspection of 022, use the following only if the preceding inventory shows the expected functions. Spot-check lock ordering, then compare the full bodies against the release candidate.

```sql
begin read only;
select pg_get_functiondef('private.apply_command_phase1(uuid,jsonb)'::regprocedure);
select pg_get_functiondef('private.cancel_order(text,text)'::regprocedure);
select pg_get_functiondef('public.hb_expire_orders()'::regprocedure);
commit;
```

On the local machine, compare with `git show b2fa7e31:supabase/migrations/202612080022_order_deadline_clock.sql`. In the hosted dashboard, read the Data API exposed schema settings and confirm `public` for this project. Preserve status and error codes only from any follow-up authenticated API probes. Avoid the broad boundary script for this investigation because it includes RPCs that can write if invoked with suitable authorization.
