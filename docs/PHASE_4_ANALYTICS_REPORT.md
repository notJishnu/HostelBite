# Phase 4.3 admin analytics

8 December 2026. Implemented on the local `sayan` checkout. The migration and dashboard are ready for implementation review. [Approved audit](PHASE_4_ANALYTICS_AUDIT.md)

## Dashboard

Team Admin → Marketplace analytics shows summary cards, daily line charts with a paged numeric view, and hostel comparison bars and counts. The dashboard supports Today, Last 7/30/90 days and custom dates. Selecting a hostel in the comparison filters the overview and daily trends. Loading and retry states are separate for the overview and comparison. The screen uses the Phase 3 light and dark palettes. Demo mode displays an unavailable state.

## Metrics and dates

The UI displays both endpoints as inclusive calendar dates in `Asia/Kolkata`. The database uses a half-open timestamp interval from local start midnight to the following midnight after the end date, capped at the query timestamp. Presets include the current day. Custom ranges may contain up to 366 calendar days and may end no later than today.

| Metric | Counting rule |
| --- | --- |
| Requests | One non-validation order per `created_at`. |
| Accepted requests / order trend | One non-validation order per `accepted_at`, including orders later cancelled. |
| Completed pickups | One completed non-validation order per recorded `completed_at`. The API returns the recording start and leaves older completion times null. A range crossing that start may be partial. |
| Expired requests | One non-validation order with status `expired`, grouped by the original response deadline. Accepted orders cancelled after pickup timeout are excluded. |
| Repeat purchases | One completed pickup when the buyer had a strictly earlier dated pickup, or a legacy completed pickup whose deadline establishes precedence. Earlier history can be outside the selected dates and hostel and can involve a different seller. Ambiguous legacy ordering may undercount repeats. |
| Reports submitted | One eligible report per creation time regardless of disposition. New reports snapshot the subject hostel. A legacy review report uses its order's hostel. Legacy listing reports without a reliable hostel contribute to the campus total and are marked unassigned. Validation review reports and explicitly marked validation reports are excluded. |
| Active hostels | Current active, non-staged directory entries in scope. |
| Active sellers | Current distinct onboarded sellers in an active, non-staged hostel with an open shop and an eligible published, unmoderated, in-stock listing in that hostel. Suspended and deleted profiles are excluded. |
| Registered accounts | Current non-deleted app profiles, including staff and incomplete onboarding. A hostel filter uses current membership. |
| Support demand | Unavailable. The optional support email link has no ticket records. |

Dates and hostel filters apply at the event level for period metrics. Orders use their original hostel. Snapshot cards use current state. Searches for prior completed pickups never count validation orders. An order with multiple lines counts once.

## Database and API

- [Migration 020](../supabase/migrations/202612080020_admin_analytics.sql) adds nullable pickup timestamps, report scope and a validation marker, and a private recording-start row. A trigger records actual future completion transitions through existing order commands. New report inserts capture the hostel. Legacy review reports are backfilled from the linked order while legacy completion dates stay unknown.
- `hb_admin_analytics_v1(preset, start_day, end_day, hostel_id)` returns date metadata, KPIs and a zero-filled daily series with unavailable or suppressed values expressed as null.
- `hb_admin_analytics_hostels_v1(preset, start_day, end_day, after_id, page_size)` returns a hostel-ID cursor and up to 20 aggregate records. It selects the directory page before grouping request, pickup and expiry events. The client requests ten entries per page.
- Partial indexes put the range timestamp first and hostel second for requests, acceptances, expired requests, and recorded completed pickups. The queries filter on raw timestamps before bucketing in Kolkata time. Earlier pickup lookups use the existing order buyer index. Current seller availability uses an existence check against eligible inventory. No report or profile index was added on the current evidence.
- Both security definer RPCs require an authenticated team admin with a non-deleted profile and use an empty search path and fixed SQL with typed parameters. Anonymous access and direct private-table access are denied. Responses carry hostel directory information and counts without individual orders, student identities, or report content. A hostel count from one to four is suppressed in cards, comparisons and trends. Zero remains visible. Campus totals remain available to existing campus-wide team admins.

## Verification

- Strict TypeScript and all **63 automated tests** passed. The SQL tests covered Kolkata boundaries, zero activity, invalid filters, original hostel, legacy dates, the normal completion command, repeat history outside the period, report scope, validation exclusion, duplicate prevention, privacy suppression, pagination, and denied routes for anonymous, non-admin and deleted admin accounts. Existing marketplace, hostel lifecycle, and announcement regression tests passed.
- The existing isolated browser smoke test passed onboarding, purchasing, reviews, hostel lifecycle and suspended-seller flows.
- The analytics browser fixture passed Team Admin navigation, light and dark modes, daily values, hostel paging and filtering, custom date validation, and retry after an intercepted service failure. Web and Android bundle exports passed.
- The repository has no lint script or configured linter. `npm run lint` reports the missing script. The configured Prettier check passed on the changed app, test, and browser script files.

## Local performance

PGlite hosted in Node on Windows, with 24,000 orders spread across 12 fixture hostels and up to 365 days. The targeted run made 20 calls per endpoint per shape. The first query is reported separately, with the median and nearest-rank p95 of the remaining 19 calls. The fixture primarily exercises requests, acceptances, expiry and legacy completion rows. It does not represent a mature pickup/repeat workload.

| Query | Before warm p50 / p95 | After first call | After warm p50 / p95 | Serialized response |
| --- | ---: | ---: | ---: | ---: |
| Campus overview, 90 days | 35.3 / 47.9 ms | 31.3 ms | 24.7 / 31.4 ms | 8,934 bytes |
| Hostel overview, 7 days | 18.8 / 27.9 ms | 5.3 ms | 3.1 / 4.2 ms | 1,041 bytes |
| Comparison, page of 10 hostels, 30 days | 126.2 / 141.3 ms | 8.0 ms | 5.2 / 6.5 ms | 1,341 bytes |

`EXPLAIN (ANALYZE, BUFFERS)` for the seven-day hostel event aggregation measured 18.6 ms before and 4.6 ms after. The changes combine timestamp indexes with SQL grouping across the page instead of repeating range scans for each hostel. These timings are local SQL results. The full suite also returned all three payloads under 9 KB with warm p95s of 37.7, 7.0 and 9.7 ms respectively.

Headless Chrome at 390 × 844 measured 105.7 ms from dashboard entry to visible KPIs. Six preset changes reached visible KPIs in 54.7–134.7 ms (median 71.8 ms). Intercepted HTTP requests took 4.6–9.6 ms across 12 overview requests (median 6.3 ms). The fixture serves prepared responses and includes browser dispatch and rendering overhead. It does not measure hosted network or database latency.

## Files

- Database and permissions: `supabase/migrations/202612080020_admin_analytics.sql`
- App and API: `mobile/src/screens/AdminAnalytics.tsx`, `mobile/src/services/analytics.ts`, `mobile/src/screens/Profile.tsx`, `mobile/src/navigation/types.ts`, `mobile/App.tsx`
- Verification: `mobile/tests/backend.test.mjs`, `mobile/scripts/analytics-preview-check.mjs`
- Status: `docs/PHASE_4_ANALYTICS_AUDIT.md`, `docs/PHASE_4_AUDIT.md`, `docs/PHASE_4_COMPLETION_REPORT.md` and this report

## Remaining acceptance and limits

- Verify the hosted migration ledger through 019 before applying 020. Measure authenticated hosted API latency, database concurrency and index write cost in isolation. Measure filter-to-visible loading on a physical Android device.
- Verify the exact ID of the retained Phase 2 listing test report and set its validation marker before operational use. Review reports linked to a validation order are already excluded. There is no reliable automatic test-report classification for legacy listing reports.
- Cell suppression reduces direct exposure of small hostel counts. Exact campus totals and overlapping date queries can still support inference by an authorized team admin. Keep the existing access boundary and revisit disclosure rules before granting any narrower staff role.
