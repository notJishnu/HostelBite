# HostelBite

## Platform
adaptive

Android first, iOS later. First distribution is an APK; public Play release follows a pilot.

## Stack
Delegated by the user: React Native, Expo, and TypeScript. Supabase is the proposed hosted backend; no remote project has been provisioned. Keep the domain model independent of UI and persistence.

## Users and purpose
KIIT students already sell packaged food manually. Make discovering available food, requesting it, and collecting it easier. Success means completed pickups and repeat purchases. Students join independently and select their own hostel. The team adds hostels gradually.

## Confirmed marketplace rules
- Unopened commercially packaged food and non-alcoholic drinks only. No homemade food, opened packets, alcohol, or tobacco.
- A listing requires name, photo, price per unit, and available quantity. Expiry date is not a required field.
- Any student can buy and immediately start selling. Sellers manually open and close their shop.
- Only same-hostel purchases. One cart/order belongs to one seller; concurrent orders from different sellers are allowed. No partial acceptance.
- Requests expire after 15 minutes. Stock is reserved only on acceptance, atomically; no overselling.
- Acceptance starts a fixed 30-minute pickup deadline. Automatic cancellation releases stock. Seller records payment and handover as completed.
- Either party can cancel before completion with a reason. Cash, UPI, or both are chosen by seller; money never flows through the platform.
- One visible pickup room per seller. Existing orders preserve agreed prices and pickup details.
- Hostel changes require no active purchases or sales; old-hostel listings are unpublished.
- Google sign-in for zero-spend pilot. Phone/WhatsApp contact is optional and seller opt-in; supplied numbers are not verified.
- In-app chat, follow sellers for new-listing alerts, order notifications, 1–5 stars with optional written review after completion.
- Equal-access team admins manage hostels, reports, and selling suspensions. Suspended sellers may still buy.
- Free for users; no initial infrastructure spending. No fixed launch deadline; prioritize quality.

## Defaults and open decisions
Pre-order chat is a proposed default, not explicitly confirmed. Suspension cancels pending requests and requires admin handling of accepted orders (proposed). No real hostel names were supplied: demo hostels must be explicitly labeled, never passed off as KIIT's official directory. Profile name and room are independently editable (interpretation of user's confirmation).

## Brand and evidence
HostelBite, English, playful student brand. No real product photos, seller profiles, logo, or campus directory supplied. All fixture data is illustrative and must be labeled demo.

## Delivery status
First milestone: local, persistent, interactive Android demo and tested order engine. Live authentication, shared server state, scheduled expiry, remote moderation, chat delivery, and push notifications require subsequent backend integration. Do not expose demo account switching as production authorization.
