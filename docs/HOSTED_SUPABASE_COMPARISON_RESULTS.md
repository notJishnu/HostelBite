# Hosted comparison results

12 December 2026. Owner evidence pending. Record project reference, observation time, reviewer and evidence file for every verdict. Use equivalent, divergent, absent or unverified. Do not infer absence from an HTTP 404. [Read-only queries](HOSTED_SUPABASE_OWNER_CHECKLIST.md)

| Migration | Required comparison | Evidence / verdict |
|---|---|---|
| 018 | Hostel fields, constraints, lifecycle rules and legacy/current reads | Unverified |
| 019 | Announcement tables, RLS, targeting and worker RPCs | Unverified |
| 020 | Analytics columns, indexes, triggers, coverage and aggregates | Unverified |
| 021 | Moderator scopes, private notes, workflow and queue | Unverified |
| 022 | Order handler, cancellation, expiry and dispatcher reachability | Unverified |
| 023 | Support tables, RPC, RLS and deletion scrub | Unverified |
| 024 | Membership and food fields, triggers and command wrapper | Unverified |
| 025 | Exact membership hostel/revision checks | Unverified |

For each RPC capture schema, named arguments/defaults, overloads, security definer, search path, effective schema USAGE and EXECUTE for anon/authenticated/service_role, and body authorization verdict.

| RPC | Catalog / effective grants / API resolution |
|---|---|
| hb_announcements_v1 | Unverified / Unverified / Unverified |
| hb_admin_analytics_v1 | Unverified / Unverified / Unverified |
| hb_admin_analytics_hostels_v1 | Unverified / Unverified / Unverified |
| hb_moderation_access_v1 | Unverified / Unverified / Unverified |
| hb_moderation_queue_v1 | Unverified / Unverified / Unverified |
| hb_support_v1 | Unverified / Unverified / Unverified |
| hb_membership_v1 | Unverified / Unverified / Unverified |
| hb_food_info_v1 | Unverified / Unverified / Unverified |

| Definition or setting | Private comparison verdict |
|---|---|
| private.apply_command_phase1(uuid,jsonb), 022 | Unverified |
| private.cancel_order(text,text), 022 | Unverified |
| public.hb_expire_orders(), 022 | Unverified |
| public.hb_command(jsonb,uuid) through current dispatcher chain | Unverified |
| public.hb_command_v2(jsonb,uuid) through current dispatcher chain | Unverified |
| public.hb_membership_v1(text,jsonb), 025 | Unverified |
| Hosted Data API exposed schemas and public exposure | Unverified |
| Ledger versions compared with actual object effects | Unverified |

Compare with release candidate b2fa7e31a3b58306690807b1bbe1a15a90ad144b. Definition fingerprints support triage; inspect full bodies privately for semantic differences. Record deadline clock placement after locks and inventory acquisition, full request/pickup windows, and membership revision plus hostel checks. Keep credentials and application data out of evidence.
