# Phase 6 Android acceptance checklist

12 December 2026. Every item is **NOT TESTED** for the final candidate until the operator records actual device evidence. Earlier device and browser checks remain historical.

## Test record and setup

- [ ] Record candidate commit, APK hash/version/build, device model, Android version, timezone, network, tester and time. Use a separate staging backend, synthetic buyer and seller identities and clearly labelled test listings. Confirm staging guard and server parity first.
- [ ] Record backup build and recovery instructions. Preserve existing user data when testing an upgrade. Use an authorized crash destination with matching release symbols and restricted access.

## Sign-in and marketplace

- [ ] Google sign-in completes the installed app redirect. Relaunch and process termination retain the expected session. Sign-out/account switching clears prior-account data and notification routes.
- [ ] Buyer and seller join the same synthetic hostel. Seller creates a sealed-food listing with a real picker photo, opens shop and adjusts stock. Buyer searches, filters, saves and requests a single-seller bag.
- [ ] Seller accepts once. Confirm stock and fixed 30-minute pickup deadline, agreed prices, pickup details and payment choice. Complete one pickup and verify history/review. Use simulated payment only.
- [ ] Leave another pending request untouched for its natural 15-minute deadline. Leave an accepted request for its natural pickup timeout. Verify terminal states and stock restoration, including after reconnect/relaunch. Check same-hostel boundaries with another synthetic hostel.
- [ ] Exchange participant chat both ways. An outsider cannot read or send. Read state stays unacknowledged in the background and advances on viewing the conversation.

## Notifications and recovery

- [ ] On authorized staging devices verify permission prompt, foreground alert, background receipt, tap-to-order/chat and current-account recipient handling. Test preferences and correct listing/announcement targeting, including revoked eligibility on open.
- [ ] Disable connectivity during a command, then restore it and retry. Confirm the existing operation is reconciled once, without duplicate stock effects. Terminate the app around request/acceptance and reopen to verify durable pending-action recovery.
- [ ] Reopen after extended background time and ensure countdowns, expiry, messages and listing availability revalidate.

## Usability and crash reporting

- [ ] Light/dark themes and large system text keep controls readable and reachable. TalkBack order, labels, modal focus isolation/restoration and system Back work. Reduced-motion preference is respected.
- [ ] Listing and chat fields remain visible above the keyboard. Navigation labels and bottom inset fit edge-to-edge screens; long names, error text and photo selection/cancellation do not clip controls.
- [ ] An intentional JavaScript test error in an authorized test build reaches the configured destination with expected release identity and sanitized fields.
- [ ] An intentional native test crash reaches the destination after restart with matching symbols. Inspect the received event for unwanted identities, chat, tickets, contacts or media. A JavaScript event alone cannot pass native crash acceptance.

## Decision

For each item record PASS, FAIL or BLOCKED with sanitized screenshots/logs and a defect reference. Stop on privacy, inventory, deadline or wrong-recipient failures. Preserve evidence and retest the corrected candidate. Require review by QA and the owner before the matrix gate closes. This document records no device test or crash delivery. [Release gate matrix](PHASE_6_RELEASE_READINESS_MATRIX.md)
