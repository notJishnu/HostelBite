# Phase 6 authoritative release gates

12 December 2026. Local investigation at `274fd576e2c63dc34798dd7823fae16ad465df10`. This matrix consolidates current gates; earlier reports retain their dated observations. PASS requires recorded evidence, FAIL records an observed unsuccessful check, BLOCKED requires access or setup, and NOT TESTED has no completed acceptance evidence. No hosted observation was refreshed.

| Gate | Status | Existing evidence | Missing evidence / exact next action | Responsible role | Owner / device access |
|---|---|---|---|---|---|
| Local regressions and isolation | PASS | Phase 2 regular tests 78/78; Phase 5 PostgreSQL 12/12 and offline safeguards 2/2 | Retain run evidence and tie future candidate changes to new checks | Engineering | Neither for existing local evidence |
| Bundle safety | PASS | Phase 4 offline safeguards; historical bundle hash preserved | Retain immutable original and explicit generation range | Engineering | Neither |
| Supabase 018–025 parity | BLOCKED | Local migrations exist; earlier SQL Editor deployments make CLI ledger insufficient | Owner runs catalog/ledger checklist and fills comparison template | Supabase project owner / backend reviewer | Owner |
| Eight RPC definitions, signatures and grants | FAIL | December 11 eight probes returned 404/PGRST202 | Compare catalog signatures, effective grants and exposed schemas, then authorized dispatch evidence; cause unconfirmed | Supabase owner / backend reviewer | Owner |
| 022 hosted deadline fix | BLOCKED | Local independent-session regressions pass | Compare all three deployed bodies and both public command paths with candidate | Supabase owner / backend reviewer | Owner |
| 025 hosted membership revision | BLOCKED | Local stale/concurrent review tests pass | Compare exact hosted membership body, hostel/revision guards and grants | Supabase owner / backend reviewer | Owner |
| Main merge enforcement / exact candidate CI | BLOCKED | December 11 CI passed for b2fa7e31; main protection was reported false | Repository admin verifies required check “Typecheck, tests, and bundles”, review, current branch and bypass policy; capture CI for final candidate | GitHub administrator | Owner/admin |
| Two-hour endurance | FAIL | Short local gate passed; multiple long runs invalidated by stalls/timeouts | Execute uninterrupted 7,200-second run with unchanged guards and complete evidence | Test runner operator / engineering | Runner access; no device |
| Production backup and restore | BLOCKED | Synthetic SQL/photo restore and local encrypted bundle tests | Owner establishes consistent export, escrow/off-site retention and isolated managed Auth/Storage drill | Jishnu / recovery operator | Owner |
| Monitoring and incident delivery | BLOCKED | Local probes and schedules prepared; inspected incident workflows skipped | Owner verifies schedule health, alert destination, delivery, runner failure/heartbeat and response procedure | Jishnu / operations | Owner |
| Android Google sign-in | NOT TESTED | Older builds had historical acceptance; candidate exports pass | Install identified staging candidate and record sign-in, retention, sign-out and account switching | QA / owner | Owner staging setup and physical device |
| Android push | NOT TESTED | Mocked transport and historical earlier device evidence | Verify candidate recipient targeting, foreground/background/tap flow on two synthetic accounts | QA | Device and authorized staging push |
| Android crash capture | NOT TESTED | SDK/configuration prepared | Verify symbols and actual sanitized native test crash in test destination | Engineering / QA | Device and destination owner |
| Android marketplace/accessibility/recovery | NOT TESTED | Browser/local regression evidence | Execute candidate acceptance checklist and attach sanitized outcomes | QA | Physical device and staging |
| Support ownership | BLOCKED | Jishnu recorded as primary | Confirm backup owner, availability, ticket triage, incident handoff and recovery authority | Jishnu / operations lead | Owner confirmation |

## Priority order and decision

1. Obtain owner-led hosted catalog evidence, especially 022 and unresolved RPC dispatch, before proposing hosted corrections. Use the [owner checklist](HOSTED_SUPABASE_OWNER_CHECKLIST.md) and [comparison template](HOSTED_SUPABASE_COMPARISON_RESULTS.md).
2. Establish recoverability and incident response before a controlled pilot. Name the backup owner, complete the recovery drill and verify alert delivery.
3. On a stable runner complete endurance, then accept the identified Android build in isolated staging. These tasks can be prepared while hosted evidence is collected.

**HOLD public release.** The local candidate is ready for owner-led investigation. No release gate closes merely because its checklist exists. Closing a gate requires reviewer, date, exact commit/build/environment, sanitized evidence and an explicit verdict. Any candidate code, dependency or migration change requires impact review and applicable checks.

Evidence sources: [Phase 1](PHASE_1_LOCAL_READINESS_FOLLOWUP.md), [Phase 2](PHASE_2_REGRESSION_HARDENING.md), [Phase 3](PHASE_3_RELEASE_CANDIDATE_INTEGRITY_AUDIT.md), [Phase 4](PHASE_4_DEPLOYMENT_SAFETY.md), [Phase 5](PHASE_5_HARNESS_INTEGRATION_VERIFICATION.md), [December 11 launch check](LAUNCH_CHECK_2026-12-11.md), and [operations ownership](RELEASE_OPERATIONS.md). Phase 1's Sentry installation issue and initial generator risk were subsequently addressed in Phases 2 and 4. Hosted parity remains open.
