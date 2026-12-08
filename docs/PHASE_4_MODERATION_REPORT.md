# Phase 4.4 campus-wide moderation

8 December 2026. Implemented locally on `sayan`. [Approved audit and role model](PHASE_4_MODERATION_AUDIT.md)

## Implemented

- The moderation queue covers listing and review reports. PostgreSQL applies hostel, status, category, target, priority, assignment and India calendar-date filters. Queue pages sort newest first or by priority then newest, using creation time and report ID as tie-breakers. A cursor is tied to its filters and sort.
- Team Admin can grant and revoke individual hostel access, assign or reassign eligible staff, change priority, handle escalations and hide reported content. Assigned hostel moderators can review, escalate, resolve or reject an eligible case. Moderators may add private notes within their scope on cases that have not been escalated. Team Admin has exclusive write authority once a case is escalated.
- Pending, Under review, Escalated, Resolved and Rejected project to the original student status values `open`, `reviewing`, `reviewing`, `resolved` and `dismissed`. Legacy responses and the resolved flag remain compatible. New decisions record a reason, actor, time and report reference. Closed decisions require a separate reporter response. Team Admin must explicitly reopen a terminal case before another decision.
- Case detail shows recorded hostel, current assignment, the reported content when visible to staff, and paged activity or private notes. A moved listing’s current content requires team admin access. Reports without a recorded hostel stay with Team Admin.

## Migration and interfaces

[Migration 021](../supabase/migrations/202612080021_campus_moderation.sql) builds on versions 018–020. It reuses the original report hostel field recorded in migration 020, preserves legacy report events, adds private hostel grants and event tables, and adds assignment, priority, revision and escalation fields. Legacy commands reach the same transition logic. Historically missing reasons are displayed as unavailable. Legacy calls making a new decision must supply the required reason and, for closure, public response. The older `hb_report_detail_v1` retains its administrator-only response shape.

| RPC | Boundary |
| --- | --- |
| `hb_moderation_access_v1` | Returns the signed-in user's staff capability and allowed hostel directory. |
| `hb_moderation_queue_v1` | Staff-only filtered queue, up to 40 records per page. |
| `hb_moderation_detail_v1` | Scoped report and content details, with available actions. |
| `hb_moderation_history_v1` | Scoped keyset pages of activity or private notes. |
| `hb_moderation_staff_v1` | Admin-only account lookup, optionally restricted to eligible report assignees. |
| `hb_moderation_grant_v1` | Admin-only, audited grant or revocation of a hostel scope. |
| `hb_moderation_action_v1` | Permission-checked assignment, decision, note, priority and content actions, with a report revision and request ID. |

## Security and compatibility

- Public and anonymous execute are revoked. The authenticated RPCs enforce live profile, role, hostel and assignment rules in PostgreSQL. Moderator grants do not confer Team Admin privileges. Revocation and case mutations serialize on the same transaction lock, and subsequent reads and writes recheck access. Historic assignments remain auditable even when an assignee loses access.
- Events and notes have no application edit or delete operations and no direct authenticated table grants. Private reasons and notes stay out of student responses and notifications. Older administrator snapshots continue to provide their legacy admin-only report events. New decisions have a linked compatibility entry that the new history skips, so each decision appears once.
- A report insert and reopen guard prevents new duplicate open reports for the same reporter and target without deleting historical records. Request IDs prevent repeat actions on retry, revisions reject stale mutations, and closing, hiding and assignment reject duplicate no-op actions. Separate reporters can still flag the same item.
- The migration adds indexes for queue chronology and hostel scope, report history and duplicate lookups. It does not alter the Phase 4.1–4.3 RPC contracts, announcement worker, authentication system or student reporting entry points.

## Files

- Database: `supabase/migrations/202612080021_campus_moderation.sql`
- App: `mobile/App.tsx`, `mobile/src/navigation/types.ts`, `mobile/src/domain/moderation.ts`, `mobile/src/services/moderation.ts`, `mobile/src/screens/{Moderation,Profile,Trust}.tsx`
- Verification: `mobile/package.json`, `mobile/tests/{backend.test.mjs,moderation.test.ts}`, `mobile/scripts/moderation-preview-check.mjs`
- Documentation: `docs/PHASE_4_MODERATION_AUDIT.md`, `docs/PHASE_4_AUDIT.md`, `docs/PHASE_4_COMPLETION_REPORT.md` and this report

## Verification

- All 66 automated tests passed. New SQL integration tests apply 021 over a historical report and decision. They cover scoped queue and detail, Kolkata midnight boundaries, priority paging and cursor checks, inappropriate assignment and decisions, real reassignment, revocation, deleted profiles, legacy commands and reasons, duplicate submission through both command versions, revision conflicts and private-note replay. They also check both student snapshot versions for private text. The UI unit test covers decision controls for assigned, escalated and closed cases.
- The isolated marketplace browser regression passed. The moderation browser fixture passed narrow-screen views with both palettes, queue retry, filtering, scope grant, assignment, note history and escalation. The browser test uses intercepted RPC responses. SQL integration tests exercise the actual role and data boundaries.
- TypeScript, Prettier, and the web and Android bundle exports passed. The Android export verified compilation. It was not installed on a device.

## Remaining acceptance

- Review the hosted ledger through migration 020 before any rollout. Local tests use PGlite with simulated Auth and Storage. Hosted privileges, concurrent request volume and native device behavior still need acceptance.
- Legacy listing reports with unknown hostel attribution remain in the Team Admin queue. Historical reasons and notes are shown only to the extent the original data was saved. A request that completed before a grant was revoked may already have displayed data in that client's memory. Subsequent server requests use the latest committed grant.
- The new queue is paged independently. Existing broad admin marketplace snapshots remain available for compatibility and are a separate scaling consideration.
