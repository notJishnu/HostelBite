# Phase 1 progress

Implemented in the source:

- Explore: trimmed search, category filters, ₹50 budget and UPI filters, deterministic name/price sorting, clear-filter recovery, and batches of 20 cards.
- Orders: active/all views, active orders first, earliest deadline first, newest history first, and batches of 20.
- Seller: active order queue with deadlines and order links, low-stock count, and recorded completed sales summary. This is a summary of loaded records, not accounting or confirmed digital payments.
- Listings: name/photo validation and price/stock bounds aligned with the existing domain rules. Photos resize to at most 1,200 pixels and become compressed JPEGs before upload.

Already present: server-enforced stock reservation, fixed request/pickup deadlines, order countdown, idempotent command recovery, shared button submission locks, retry messages, and order/chat/new-listing notification preferences.

Remaining Phase 1 work:

- Server-side pagination: card batching reduces rendering only; the snapshot still fetches the full authorized dataset. Introduce versioned RPCs and regression coverage before changing the deployed backend.
- Hosted performance/error monitoring and peak-load validation.
- Firebase/Expo push credentials, worker schedule, and real delivery checks.
- Physical-device validation of the new filters, seller queue, image picker/compression, large fonts, and weak-network retry behavior.
- A new APK is required for these changes, including the new native image-manipulation module. The existing artifacts/HostelBite.apk is the earlier working build.

Preserve the established cream/orange/cocoa design while improving task clarity. No new order stages or deadline rules were introduced.
