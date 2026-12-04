# Phase 1 — implementation status

Updated 4 December 2026.

Phase 1 code and backend implementations are complete. At the user's request, APK building and installation are deferred until Phase 2 is complete. Pilot acceptance tests are tracked separately below.

## Implemented

- Discovery: food/seller search, categories, budget and UPI filters, global server-side name/price sorting, keyset pagination, loading/error/empty states, and filter recovery.
- Orders: active/history views, earliest active deadline first, fixed countdowns, role-filtered history pages, individual detail retrieval, and server-enforced atomic reservations and expiry.
- Seller tools: active-order queue, shop availability, stock controls, low-stock counts, validated listings, all-time completed-sales totals from the server, and JPEG photo resizing/compression.
- Network recovery: 30-second response deadlines, safe durable command retries, account/hostel cache isolation, and background page revalidation without resetting loaded depth.
- Notifications: separate order/chat/listing preferences, FCM credentials, minute dispatch schedule, retries/receipts, high priority for order/chat/operations, recipient-aware foreground visibility, and authorized order/listing tap routing.
- Monitoring: five-minute health scans for overdue orders, stalled/exhausted push jobs, and repeated client errors; deduplicated admin inbox/push alerts; on-demand health dashboard; seven-day retention for coarse app-error reports.
- Screen recovery: a render-error boundary with retry and coarse diagnostics. Diagnostic reports contain error codes, app version, platform and a daily reporter pseudonym; they do not include raw exceptions, stack traces, chat content, photos or device tokens.

Migrations 001–013 are deployed. Push and monitoring schedules are configured separately by `supabase/configure-push.sql` and `supabase/configure-monitoring.sql`. Old RPCs remain available for the earlier APK.

## Verification

- TypeScript passes; all 39 automated tests pass.
- Tests cover SQL authorization, stock conflicts, idempotency, exact deadline boundaries, participant privacy, global sort cursors, bounded pages, notification recipients, rate-limited diagnostics, alert deduplication/recovery, cache isolation, and network cancellation/deadlines.
- A local PGlite check with 1,000 listings kept pages at 20 items and under 15 KB, with p95 around 5 ms across 20 reads. This is not a hosted concurrent-load benchmark.
- Android export passes. Mobile-width browser checks cover discovery, empty search recovery, seller dashboard and invalid listing submission; final browser logs contain no rendering errors.
- Live HTTP checks confirm both Edge Functions and all tested new RPCs reject unauthenticated/anonymous calls.
- On the realme RMX3842, version 0.3.0 was installed with app data preserved, notification permission and token registration succeeded, and the user confirmed scheduled push receipt and tap-to-open.

## Final APK

The cancelled 0.3.1 / versionCode 3 candidate is superseded by the combined Phase 1 and Phase 2 release, 0.4.0 / versionCode 3. See PHASE2.md for current release status.
Queued Expo build [12a562cc](https://expo.dev/accounts/jishnu_guha/projects/hostelbite/builds/12a562cc-af84-4798-a04e-6bc5cc3b9c72) was cancelled when the user deferred APK work. The superseded queued build 04745985 was also cancelled before building. The user subsequently requested building only after Phase 2 is complete.
The combined 0.4.0 / build 3 release is built and installed with app data preserved. `artifacts/HostelBite.apk` is the current download; the versioned 0.3.0 APK remains a backup. Package verification, retained sign-in, new screens, push tap navigation, native background/read handling and network recovery are recorded in PHASE2.md.

## Pilot acceptance checks

These are validation tasks, not missing Phase 1 implementations:

- Complete a real two-account purchase and chat exchange, including pickup and expiry, without using admin impersonation.
- Verify order/listing-specific push navigation on the phone, foreground alerts, and sign-out/account switching.
- Test real image-picker uploads, process-kill recovery, weak Wi-Fi, TalkBack and large fonts.
- Run an authenticated hosted concurrency test before broad campus rollout.

The pilot retains full snapshot collections for profiles, reviews, messages, reports and seller inventory. Further pagination of those collections is a scaling follow-up. Native OS crash collection, external email/SMS alerts and offline purchasing are not implemented; the Phase 1 monitoring solution reports coarse app errors and operational health through Supabase and the admin app.

No paid plan has been enabled. KP-12 and the user's deferred room choice are preserved.
