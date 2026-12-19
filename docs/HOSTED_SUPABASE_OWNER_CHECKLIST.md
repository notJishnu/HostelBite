# Hosted Supabase owner checklist

12 December 2026 · Release candidate `b2fa7e31a3b58306690807b1bbe1a15a90ad144b`. All hosted verification statuses below are **unverified**. The December 11 HTTP results are historical observations. [Phase 1 verification report](HOSTED_SUPABASE_VERIFICATION.md)

Run the numbered SQL blocks in the intended project's Supabase SQL Editor. Confirm the project in the dashboard first. Return metadata, status codes and concise findings only. Keep full function definitions private and omit credentials, tokens, request bodies containing student data, and application records. These steps invoke no application RPCs and make no database or project changes.

## Owner SQL checklist

**1. Check whether the ledger exists.** This proves whether the expected relation resolves. It cannot show which migrations ran manually or whether any recorded migration is fully installed.

```sql
begin read only;
select to_regclass('supabase_migrations.schema_migrations') as ledger_relation;
commit;
```

**2. List recorded versions, only if step 1 returns a relation.** This proves which version IDs the ledger records and exposes gaps. A missing row does not disprove an SQL Editor deployment. A present row does not prove current object or data parity.

```sql
begin read only;
select version from supabase_migrations.schema_migrations order by version;
commit;
```

**3. Capture RPC and dispatcher metadata.** This lists catalog matches in every schema, including overloads, argument names/types/defaults, result type, effective privileges and a definition fingerprint. It cannot show the running PostgREST schema cache, deployed Data API exposure settings or whether the functions enforce the intended behavior at runtime. The SQL Editor's own privileges are irrelevant to app-role access.

```sql
begin read only;
select n.nspname as schema_name, p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_function_arguments(p.oid) as args_with_defaults,
       pg_get_function_result(p.oid) as result_type,
       p.prosecdef as security_definer,
       array(select val from unnest(p.proconfig) as cfg(val)
             where val like 'search_path=%') as search_path_settings,
       has_schema_privilege('anon', n.oid, 'USAGE') as anon_usage,
       has_schema_privilege('authenticated', n.oid, 'USAGE') as auth_usage,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute,
       md5(pg_get_functiondef(p.oid)) as definition_md5
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where p.prokind='f' and p.proname in (
  'hb_announcements_v1','hb_admin_analytics_v1','hb_admin_analytics_hostels_v1',
  'hb_moderation_access_v1','hb_moderation_queue_v1','hb_support_v1',
  'hb_membership_v1','hb_food_info_v1','hb_expire_orders','hb_command',
  'hb_command_v2','apply_command','apply_command_before_food',
  'apply_command_before_moderation','apply_command_phase3',
  'apply_command_phase1','cancel_order'
)
order by 1,2,3;
commit;
```

**4. Inventory the main relation markers.** This returns schema definitions, not table contents. A missing relation has `present=false`. Compare types/defaults, RLS, policy identifiers and expressions, constraints, index definitions, and trigger definitions/enabled states. These are catalog markers, not a complete schema diff or proof of backfills, scheduler execution, or effective end-to-end isolation.

```sql
begin read only;
with wanted(name) as (select unnest(array[
  'hostels','profiles','notifications','announcements','announcement_targets',
  'announcement_campus_publishers','announcement_activity','orders','reports',
  'report_events','analytics_coverage','moderator_hostels','moderation_events',
  'support_tickets','support_events','membership_checks','listings'
])),
targets as (
  select w.name, c.*
  from wanted w
  left join pg_class c on c.oid=to_regclass(format('private.%I',w.name))
)
select t.name, t.oid is not null as present, t.relrowsecurity as rls,
       array(select format('%I %s%s%s',a.attname,format_type(a.atttypid,a.atttypmod),
                    case when a.attnotnull then ' NOT NULL' else '' end,
                    coalesce(' DEFAULT '||pg_get_expr(d.adbin,d.adrelid),''))
             from pg_attribute a left join pg_attrdef d
               on d.adrelid=a.attrelid and d.adnum=a.attnum
             where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped
             order by a.attnum) as columns,
       array(select pg_get_constraintdef(k.oid) from pg_constraint k
             where k.conrelid=t.oid order by k.conname) as constraints,
       array(select pg_get_indexdef(i.indexrelid) from pg_index i
             where i.indrelid=t.oid order by i.indexrelid) as indexes,
       array(select g.tgenabled::text||' '||pg_get_triggerdef(g.oid)
             from pg_trigger g where g.tgrelid=t.oid and not g.tgisinternal
             order by g.tgname) as triggers,
       (select jsonb_agg(to_jsonb(v) order by v.policyname)
        from pg_policies v where v.schemaname='private' and v.tablename=t.name) as policies
from targets t order by t.name;
commit;
```

**5. Read the actual bodies for the deadline fix, its callers, and membership revision.** This proves the installed definitions for the exact signatures returned. Null means the signature did not resolve. Compare bodies privately against the release candidate. A body match cannot prove historical execution, a concurrency pass, or a valid API cache.

```sql
begin read only;
select signature, pg_get_functiondef(to_regprocedure(signature)) as definition
from (values
  ('private.apply_command_phase1(uuid,jsonb)'),
  ('private.cancel_order(text,text)'),
  ('public.hb_expire_orders()'),
  ('public.hb_command(jsonb,uuid)'),
  ('public.hb_command_v2(jsonb,uuid)'),
  ('private.apply_command(uuid,jsonb)'),
  ('private.apply_command_before_food(uuid,jsonb)'),
  ('private.apply_command_before_moderation(uuid,jsonb)'),
  ('private.apply_command_phase3(uuid,jsonb)'),
  ('public.hb_membership_v1(text,jsonb)')
) as expected(signature);
commit;
```

**Dashboard check.** Read the hosted Data API settings to see whether `public` is exposed. Do not save changes. Compare that setting with step 3. Neither the dashboard setting nor a SQL Editor session setting proves that PostgREST has loaded the signatures. Leave cache status unverified unless existing API evidence or a separately approved read-only API check resolves it.

## Migration comparison matrix

Use steps 1–2 for bookkeeping and steps 3–5 for deployed evidence. If only some markers match, record partial evidence rather than a verified migration.

| Migration version | Expected objects and behavior | Hosted evidence required | Verification status |
|---|---|---|---|
| 202612070018 | Hostel code, staged flag and uniqueness. Active-hostel restrictions with legacy/current compatibility. | Hostel DDL and active-hostel helper, command, page, detail, photo and snapshot bodies compared with the release chain. | Unverified |
| 202612070019 | Announcement tables and RLS, audience and preferences, push fan-out/preflight, updated claim/snapshot paths. | Relation metadata, announcement and worker function definitions, authenticated/service grants. Database parity alone cannot prove worker deployment. | Unverified |
| 202612080020 | Completion clock/trigger, analytics coverage, report scope and historical backfill, admin aggregates. | Columns, triggers, indexes, both analytics bodies/grants and owner-reviewed aggregate backfill/coverage evidence. Schema metadata alone cannot prove backfill completion. | Unverified |
| 202612080021 | Moderator hostel scope, report workflow/history, duplicate guards and private-note isolation. | Staff/report DDL and triggers, staff RPC bodies/grants and command delegation. Runtime access acceptance is separate. | Unverified |
| 202612080022 | Post-lock deadline decisions across request, acceptance, completion, cancellation and expiry. | All three changed bodies and both dispatcher paths, with private helpers restricted and expiry service-only. | Unverified |
| 202612080023 | Scoped support tickets/events, deduplication and account-deletion scrub. | Support tables, RLS, indexes and scrub trigger, support RPC body and grants. | Unverified |
| 202612080024 | Membership checks/invalidation, pack/best-before fields, food RPC and command wrapper. | Membership/listing DDL, trigger, food and membership signatures/grants and the updated dispatcher. Compare the final membership body with 025. | Unverified |
| 202612090025 | Membership decisions validate hostel and review revision with the existing signature. | Full membership body compared with 025. A matching signature or reachable 024 RPC is insufficient. | Unverified |

## RPC comparison matrix

All local signatures are in `public`, return `jsonb`, and are `SECURITY DEFINER` with an empty search path. Expect authenticated execute and no anonymous execute. For every row, compare schema exposure, exact named arguments/defaults and grants from step 3, then inspect the stated body gate. All eight had **404/PGRST202 on December 11**, which does not prove a missing migration.

| RPC | Required args and optional args in brackets | Expected body gate | Hosted verification |
|---|---|---|---|
| `hb_announcements_v1` | `[admin_view boolean, before_at timestamptz, before_id uuid]` | Audience-scoped signed-in access, admin-only admin view. | Unverified |
| `hb_admin_analytics_v1` | `preset text, [start_day date, end_day date, hostel_id text]` | Non-deleted team admin. | Unverified |
| `hb_admin_analytics_hostels_v1` | `preset text, [start_day date, end_day date, after_id text, page_size integer]` | Non-deleted team admin. | Unverified |
| `hb_moderation_access_v1` | None | Capability result for caller, without exposing staff data to students. | Unverified |
| `hb_moderation_queue_v1` | `[filters jsonb, sort_by text, after_cursor jsonb, page_size integer]` | Team admin or hostel-scoped moderator. | Unverified |
| `hb_support_v1` | `action text, [payload jsonb]` | Own tickets or scoped staff access, admin-only metrics. | Unverified |
| `hb_membership_v1` | `action text, [payload jsonb]` | Signed-in profile, admin review, no self-verification, matching hostel/revision. | Unverified |
| `hb_food_info_v1` | `action text, [payload jsonb]` | Authorized listing reads and seller-only edits. The nested key is `payload.id`. | Unverified |

The December 11 food probe used `payload.listingId`. Correct that input when interpreting a later authorized probe. A nested payload mismatch does not explain a function signature resolution error.

## How to compare migration 022

On the local checkout, run `git show b2fa7e31:supabase/migrations/202612080022_order_deadline_clock.sql`. Compare step 5's full definitions with that source. Compare wrapper bodies against their final definitions through 025. For a fingerprint comparison, use the same `pg_get_functiondef` query on an already available isolated candidate database. A different fingerprint can reflect formatting. Do a body diff before calling it semantic drift.

Check that `apply_command_phase1` samples wall time after lock-sensitive validation, writes the full 15-minute request window, locks inventory before the final acceptance check, and derives the 30-minute pickup window from the sampled acceptance time. Confirm that completion and cancellation use the post-order-lock deadline check, that `cancel_order` uses wall time for pending expiry classification, and that `hb_expire_orders` samples its cutoff after `private.lock_market()`. Trace both public command versions through their dispatcher chain to the shared handler. Check the service-only expiry grant and preserve the receipt path. The presence of `clock_timestamp()` alone is insufficient.

## Minimum evidence before proposing remediation

1. Confirm the intended hosted project and capture ledger existence and versions, or record the exact permission error.
2. Capture per-RPC catalog presence, all overloads, effective schema usage and execute grants, and the reported hosted Data API exposed schemas. Record a specific mismatch before inferring a missing definition or grant problem. If catalog and settings match, leave cache state open until supported by authorized API evidence.
3. Compare the 022 bodies and dispatcher chain, the 025 membership body and migration-specific schema effects. Get aggregate-only coverage or backfill evidence before making any claim about data effects. Keep equivalent, divergent, absent and unknown separate.

The owner should return the sanitized output from steps 1–4, the exposed-schema setting, and private comparison verdicts from step 5. No ledger repair, migration replay, grant change or cache reload is part of this checklist.
