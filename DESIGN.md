# HostelBite visual system

Student marketplace in Operate mode: the next available snack and pickup room lead, not promotional banners. A warm canteen palette and rounded, confident typography supply the playful identity while Android navigation remains familiar.

- Cream canvas, white surface, deep cocoa text, burnt-orange primary, pale peach selection, dark green availability. Dark scheme uses warm charcoal surfaces and lighter orange actions.
- Four labeled Material-style destinations: Explore, Orders, Sell, Profile. Stack navigation for cart and product creation; system Back works.
- Food feed uses two columns when space permits and a constrained reading width on wide previews. Search, category chips, product price, stock, room, and seller status are immediately available.
- Rounded 16dp product surfaces, 12dp buttons, 48dp minimum controls, 8dp spacing rhythm. No decorative gradients, fabricated social proof, or emoji icons.
- Nunito Sans brand typography with system fallback. Body 16, labels 12–14, titles 22–30. Respect native text scaling and safe areas.
- Product imagery uses selected seller photos. Seed items use visibly illustrative placeholders until real images are supplied.
- Clear loading, storage failure, empty inventory, sold-out, closed-shop, expired-order, and validation states. No success indication before the state transaction succeeds.

## Phase 3 component rules

- `mobile/src/ui/theme.ts` owns semantic colors, font weights, spacing, control/card/sheet radii, minimum touch size and reading width. Extra-bold Nunito gives headings their hierarchy; body copy remains regular and scalable.
- Explore puts saved food beside the bag and moves budget, payment and sorting controls into a dismissible bottom sheet. Keep search and category chips directly on the feed. Show active filters below the section heading.
- `FoodCard` is shared by discovery and recommendations: actual product image, name, seller/room, price, stock and an optional explanation. Use one column below 360dp or above 1.3× native font scale. Content height grows with text.
- Sheets use a native modal, Android Back, explicit close button, safe-area padding and scrollable content. The entrance motion is a 24dp translation over 200ms with cubic ease-out. Respect the system reduced-motion setting, including changes while running; use no entrance motion until the preference is known.
- Inputs show a primary-color focus border and themed selection. Buttons preserve async locking, busy feedback, inline recovery and 48dp targets.
- Onboarding asks for hostel first, then name and room, with previous-step navigation and privacy/pickup explanations. Never fabricate a room or imply KIIT verifies membership.
- Photograph the actual sealed package, whole and legible, in daylight on a plain background. Avoid stock photography, filters or screenshots. Check dates before selling; the upload flow compresses the selected image.
- Personal suggestions disclose saved/followed/completed-pickup reasons. Cold-start candidates are already in the main feed and do not get repeated as personal advice. Never suggest unavailable stock or a closed/suspended seller.
