# HostelBite owner handover

12 December 2026. **Public release is on hold.** The local candidate is ready for owner-led verification. Hosted migration parity and the deployed fixes remain unverified. The [release-gate matrix](PHASE_6_RELEASE_READINESS_MATRIX.md) is the authoritative gate record.

## Completed locally

- Food RPC probe payload corrected and dependency installation restored from the lockfile.
- TypeScript, syntax and formatting checks passed in the recorded local checks.
- Regular tests passed 78/78. Independent PostgreSQL regressions passed 12/12, including deadline locking, stock consistency, receipt replay and membership revision races.
- Deployment safeguard tests passed 2/2. The initial 001–005 SQL bundle is preserved. Generation now requires explicit fresh-database intent and range, writes to a separate ignored destination and refuses overwrite.
- Harness integration confirmed local Docker, disabled networking, Unix sockets, matching test database identity and cleanup of only the created container.

These results cover the documented local revisions and environments. They do not close hosted, endurance or physical-device gates.

## Access and next actions

| Access needed | Owner action | Evidence to return |
|---|---|---|
| Supabase project owner | Confirm the intended project and run steps 1–5 of the read-only owner checklist. Read Data API exposed-schema settings without changing them. Compare 018–025 object effects, eight RPC signatures/grants, the three 022 bodies and both command paths, and the final 025 membership body. | Sanitized ledger/catalog outputs, exposed schemas, definition fingerprints and private body-comparison verdicts. Record equivalent, divergent, absent or unverified per item. |
| GitHub repository administrator | Inspect main branch protection/rules and required CI checks for the intended final candidate. Any configuration change requires separate authorization. | Rule applicability, required “Typecheck, tests, and bundles” check, review/up-to-date/bypass policy and candidate CI run identity. |
| Dedicated runner operator | Arrange an uninterrupted 7,200-second local isolated endurance run under the existing guards. | Commit/image/runtime identity, exit status, full JSON/stdout evidence, stall/schedule metrics, natural expiry canaries, stock/privacy assertions and final queue drain. Earlier long runs failed or were invalid. |
| Backup and infrastructure owner | Approve a separate recovery drill, export/off-site destination, key escrow, retention and recovery operators. Verify alert scheduling, delivery and failure heartbeat under an approved operational action. | Backup completeness and retrieval checksums, escrow recovery result, isolated managed Auth/Storage restore and measured RPO/RTO; alert delivery and acknowledgement evidence without secrets. |
| QA with physical Android hardware | Use an identified staging build and synthetic buyer/seller accounts. Test Google sign-in, marketplace deadlines, chat, foreground/background push, accessibility, keyboard/layout, process recovery and actual crash capture. | APK hash/build/commit, device/OS, tester/date, item-level verdicts and sanitized screenshots/logs. Native crash evidence must include matching symbols and privacy review. |
| Operations owner | Jishnu confirms the primary role and names a backup for incidents, support triage and recovery. | Named roles, availability, escalation path and handoff responsibilities. |

Use the [Supabase owner checklist](HOSTED_SUPABASE_OWNER_CHECKLIST.md) and [comparison template](HOSTED_SUPABASE_COMPARISON_RESULTS.md), [endurance/recovery plan](PHASE_6_ENDURANCE_AND_RECOVERY_PLAN.md), and [Android checklist](PHASE_6_ANDROID_ACCEPTANCE_CHECKLIST.md).

## Evidence handling

For every gate supply the exact commit/build, environment, observation time, operator, reviewer, result and evidence reference. Share metadata and concise findings. Keep credentials, service-role keys, encryption keys, full private function bodies and student records out of chat and repository artifacts. A ledger row alone cannot prove deployment parity; a 404 alone cannot prove a migration is absent. Do not mark a gate passed from a partial run or an earlier APK.

## Actions held pending verification and separate approval

- No public launch or pilot expansion until required gates are reviewed and closed.
- No blind migration replay, initial-bundle execution, `supabase db push`, ledger repair, grant/exposure changes, cache reload or deployment based on unresolved probes.
- No production backup export/upload, restoration over production, alert activation or real-notification testing under this handover alone. Recovery and device drills require approved isolated destinations.
- Do not weaken stall, timeout, stock, privacy or deadline assertions to obtain an endurance pass. Preserve failed-run evidence and the original reproduction fixture.
- Do not stage, commit or push as part of this handover.

Start with the read-only hosted checklist. Return its sanitized evidence and comparison verdicts so the backend reviewer can identify specific gaps before proposing any hosted remediation.
