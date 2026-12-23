# Caffino Grand — Premium UI/UX Audit (Phase 9.5, planning only)

**Status:** planning report. Nothing in this document has been implemented. No application code, styles,
tokens, pages, packages, schemas, APIs, payment settings, environment files or `designs/` files were changed
while preparing it. Implementation waits for explicit approval.

**Date:** 2026-11-12 · **Scope:** web app `apps/web/src` (Next.js 16 / React 19 / Tailwind 4) against the approved
design in `designs/` and `docs/design/` (COMPONENT-SPECS, DESIGN-AUDIT, design-reference screenshots).

**Method.**
- Read-only inspection of every route under `apps/web/src/app`, every component under `apps/web/src/components`,
  `app/globals.css`, `lib/status.ts`, `lib/permissions.ts`.
- Review of the existing screenshots in `docs/design/screenshots/phase-4 … phase-9` (208 images, including the
  `design-reference/*` captures of the approved design and `responsive/*@390 / @1440` captures).
- Contrast ratios computed from the token hex values (WCAG 2.x relative-luminance formula).
- No new screenshots were taken, no server was started, and no test data was created for this audit.

**Conventions.**
- File references are relative to `apps/web/src` unless they start with `docs/` or `e2e/`.
- **[Visual]** = visual-only change (no behaviour change). **[Interaction]** = changes how something behaves
  for the user (still UI-only, no business-rule change).
- **[Future feature]** = new functionality. It is *not* part of the visual refinement and needs its own
  approval.
- **[Owner content]** = needs material from the restaurant owner; we must not invent it.
- **[Designer sign-off]** = deviates from or reinterprets the approved design.

---

## A. Executive summary

The built product is **solid, honest and close to the approved design**. Tokens match COMPONENT-SPECS §1.1 exactly,
every screen has loading/empty/error states, "not configured yet" states are clear and on-brand, and nothing fakes
data (no invented reviews, photos, prices or hours). There are no broken layouts at the captured widths.

What keeps it from feeling *premium* falls into six groups:

1. **Dead ends and wrong wording.**
   - Four admin sidebar items (Menu, Customers, Reports, Settings) have no pages. Owner/Manager land on the
     *customer* 404 with the customer header and "the dish may no longer be on the menu".
   - Customers see staff status words ("Approval", "Lost", "Quote sent") on `/account/bookings`.
   - Order tracking and the account list label the same status differently.
2. **Accessibility failures that touch almost every screen.**
   - Caption grey `#8A8F89` is used as text 133 times (3.30:1 on white, 2.93:1 on cream).
   - Warning and success badge text fail AA.
   - Gold focus rings on light surfaces are 1.48:1.
   - Four admin boards use invalid `role="tablist"` markup.
   - The admin shell has no skip link.
3. **Empty-content presentation.** Until the owner supplies photos and details, every placeholder is the same
   pale-green tile with a tiny caption. Home, About, Contact and the Party Hall gallery therefore read as unfinished
   rather than "coming soon, premium".
4. **Kitchen board not built for the kitchen.**
   - Text is 12–14px light grey.
   - There is no order-age indicator.
   - Notes and options are hidden in the drawer.
   - Buttons are 35px tall.
   - At 1024px "Ready for pickup" falls below the fold.
5. **Component drift.**
   - No `Card`, `Alert` or `Tabs` primitive: 55 hand-rolled cards, about 12 ad-hoc alert boxes, 3 local
     `Notice`, 3 local `Step`, 4 reason-dialog variants.
   - `Skeleton` and `IconButton` primitives exist but have zero production uses.
   - 150 arbitrary Tailwind values.
   - H4 rendered in Playfair at 26 sites where the spec says Inter.
   - Prices (and the ₹ glyph) rendered in Playfair in cart/checkout.
6. **Almost no motion.** Only colour transitions and pulse skeletons. There is no pressed state, no dialog,
   drawer or toast enter/exit, and no add-to-cart feedback. The reduced-motion guard already exists, so adding
   motion is safe.

Most fixes are **visual-only or UI-interaction-only** and sit in shared files (tokens, ~10 primitives,
`lib/status.ts`). One P1 item (notes visible on kitchen cards) needs the order-board API to expose a flag; that is
an API change and is marked for separate approval. Live KPIs on the Overview, admin search, the Menu/Customers/
Reports/Settings screens themselves, and configurable kitchen thresholds are **future features**, not part of this
phase.

**Counts:** 41 screens/states audited (§B) · **6 P0 · 28 P1 · 38 P2 · 25 P3** (§F).

---

## B. Screen inventory

**Quality scale:**
- Good = on-design, complete states, polish gaps only.
- Fair = works but looks generic or has visible defects.
- Weak = dead end or misleading.

**Priority** = highest open item on that screen.

### B.1 Customer website (26)

| # | Screen / Route | User type | Current quality | Issues | Recommended improvements | Priority |
|---|---|---|---|---|---|---|
| 1 | Home `/` | Guest/customer | Good (sparse with little data) | Flat mint hero/promo placeholders; 1 category / 1 pick left-aligned with large gaps; Visit Us card mostly empty; cart badge shows "0" | Branded placeholder (monogram/pattern); centre or constrain grids with <3 items; two-column Visit Us; hide badge at 0 | P1 |
| 2 | Menu `/menu` | Guest/customer | Good desktop / Fair mobile | No cart access on mobile app bar; two chip rows both start "All"; sort hidden on mobile; `aria-live` wraps the whole grid; desktop category nav not sticky | Cart icon + count in app bar; "Any diet"; mobile sort; announce "N dishes" only; sticky side nav | P0 (once ordering opens) |
| 3 | Menu category `/menu/[category]` | Guest/customer | Good | Same as Menu; not covered by the responsive e2e | Same; add to responsive suite | P0 (shared) |
| 4 | Item detail `/menu/item/[slug]` | Guest/customer | Good | Ordering closed: sticky bar shows active stepper + disabled "Add", reason hidden under the bar; no safe-area padding; mobile cart button without count; price in Playfair | Reason inside the sticky bar, disable stepper; `env(safe-area-inset-bottom)`; count badge; money in Inter | P1 |
| 5 | Cart `/cart` | Customer | Good | Duplicate `id="coupon-code"`/`coupon-error` (coupon rendered twice); "Clear cart" without confirm/undo; 12px "Remove"; ₹ in Playfair ("ł160" look) | `useId`; undo toast; 44px remove target; Inter tabular money | P1 |
| 6 | Checkout `/checkout` | Customer | Good | Mobile: errors not scrolled/focused; step subtitles hidden; mobile summary lacks items/coupon; closed state has no reason near Place Order; verified phone shown as empty-looking disabled input | Focus first error; show subtitles; collapsible item list; inline reason; read-only "Verified" row | P1 |
| 7 | Order tracking `/orders/[orderNumber]` | Customer | Good (status choreography weak) | After arrival the "Enabled when ready…" hint remains; "Arrival noted" styled as grey disabled; payment-failed hero still green "Waiting"; reassurance in error red; own status map ("Declined" vs "Rejected"); pickup code below timeline at READY | Success chip with time; warning-toned hero, neutral copy; single status map; promote pickup code at READY; transitions | P1 |
| 8 | Login / OTP `/login` | Guest | Good | Headline not aligned with logo; "Login" not active in header; no success micro-state | Align grid; active state; brief success state | P3 |
| 9 | Account overview `/account` | Customer | Fair–Good | Generic look (no approved design); tiles duplicate side nav, 5th tile leaves a hole; card titles Inter vs Playfair elsewhere; bare "Loading…" from SessionGate | Recent order/booking summaries [Designer sign-off]; skeleton | P2 |
| 10 | Account orders `/account/orders` | Customer | Fair–Good | PENDING_PAYMENT order shows "View details" not "Pay now"; no thumbnails | "Pay now" CTA linking to tracking page (existing flow) | P1 |
| 11 | Account bookings `/account/bookings` | Customer | Fair | Shows admin labels "Approval", "New", "Quote sent", "Date held", "Lost"; only "#N" text clickable; no upcoming/past grouping | Customer label variants in `lib/status.ts`; whole card as link; grouping | P1 |
| 12 | Profile `/account/profile` | Customer | Good | Save is gold here, green in admin drawers | One Save rule | P3 |
| 13 | Addresses `/account/addresses` | Customer | Good | Same Save inconsistency | Same | P3 |
| 14 | Notification settings `/account/settings` | Customer | Good | Generic card styling | Card primitive | P3 |
| 15 | About `/about` | Guest | Fair | Text-only, reads as a template; "→" text arrows | Brand/monogram band until [Owner content]; ArrowRightIcon | P1 |
| 16 | Contact `/contact` | Guest | Fair (empty content) | Map placeholder reuses photo icon, square corners; mobile sticky bar will collide with WhatsApp FAB once a number is set; sticky bar lacks safe-area | Map-specific placeholder, rounded; FAB offset/hide; safe-area | P0 (at configuration) |
| 17 | Privacy `/privacy` | Guest | Fair | Empty "published soon"; supplied text would render as one unstyled block | Prose typography (headings, lists, "last updated"); [Owner content] | P0 (content) |
| 18 | Terms `/terms` | Guest | Fair | Same; checkout/login say "you agree to the Terms" | Same | P0 (content) |
| 19 | Refund policy `/refund-policy` | Guest | Fair | Same | Same | P0 (content) |
| 20 | Book a table `/book-a-table` | Customer | Good | Seating chips `aria-pressed` inside `role="radiogroup"`; TimeSlotPicker `role=radio` without arrow keys; mobile hides step subtitles; 768–1023 Confirm at bottom of long page | Proper radio semantics/roving tabindex; show subtitles; sticky bar up to `lg` | P2 |
| 21 | Booking confirmation `/bookings/[bookingNumber]` | Customer | Good | Two filled buttons compete; no-phone fallback is plain grey text | "Back to Home" as ghost; styled fallback | P3 |
| 22 | Party Hall `/party-hall` | Customer | Good (form) / Fair (gallery) | Three placeholder tiles when no photos; "Selected →" looks like a CTA; closed state lacks "See the menu" | Hide gallery / facts layout without photos; check + outline selected state | P1 (placeholder) |
| 23 | Enquiry detail `/party-hall/enquiries/[enquiryNumber]` | Customer | Good | Two filled buttons | Button hierarchy | P3 |
| 24 | Unauthorized `/unauthorized` | Any | Fair | Customers see "Admin home" / "ask the Owner"; staff get the customer shell; no `<h1>` | Audience-specific copy; `<h1>` | P2 |
| 25 | 404 `not-found.tsx` | Any | Good (customer) | No popular links; also served to staff for missing admin routes (see #38) | Popular links; admin-styled not-found | P3 / P0 via #38 |
| 26 | Error boundary `error.tsx` | Any | Fair | Renders without header/footer | Keep chrome (or minimal brand bar) | P2 |

### B.2 Admin and kitchen (11 screens + 4 unbuilt routes)

| # | Screen / Route | User type | Current quality | Issues | Recommended improvements | Priority |
|---|---|---|---|---|---|---|
| 27 | Staff login `/admin/login` | Staff | Good | Raw inputs with 2px border; no show-password; kitchen staff always land on Overview (`adminHomeFor()` unused) | `Field` Input; toggle; role-based landing | P2 |
| 28 | Admin shell (desktop sidebar + top bar) | Staff | Good visually / Weak behaviour | No `app/admin/layout.tsx` → shell remounts and "Loading…" flashes without sidebar on each navigation; dead Notifications bell (×2); no skip link; top-bar search/meta from spec §4.13 absent | Admin layout or shell skeleton; hide bell; skip link; meta counts (search = [Future feature]) | P1 |
| 29 | Mobile admin bar + drawer | Staff | Fair | Drawer shows only Orders + Table bookings although Party Hall and Payments are responsive; user menu shows only initials | Show every permitted item [Designer sign-off]; show name | P2 |
| 30 | Overview `/admin` | Owner/Manager | Weak | Four KPI cards "—"; panels say "No live orders" even when orders exist; stale "Phase 8" comment; spec §5.5 hall panel missing | Honest "Not connected yet" copy; live data from existing endpoints is [Future feature] | P1 |
| 31 | Orders board `/admin/orders` (manager view) | Owner/Manager | Good | Invalid tablist (mobile columns); toasts cover Pause/user menu and mobile tabs; Pause orders one-tap; column titles Playfair (spec Inter 22/600); reject reason retained after "Keep order" | Real tabs; toast position/stack cap; confirm Pause; spec font | P1 |
| 32 | Kitchen view (orders board as Kitchen Staff) | Kitchen | Fair | 14px soft-grey items, 12px grey times (3.3:1); no elapsed time / urgency; notes and options only in drawer; 35px buttons, 33px chips; 1024px → 2×2 grid, Ready below fold; visual toast only; Picked-up cards show arrival noise | Kitchen density (18–20px, bold qty); elapsed-time chip; note flag on card (API change – separate approval); 44–48px targets; 3-column tablet layout; optional sound | P1 |
| 33 | Order detail drawer | Staff | Good | Error state plain red text without retry; drawer title 22/700 vs spec 28/600 | Alert with retry; spec title | P3 |
| 34 | Table bookings `/admin/bookings` | Owner/Manager/Staff | Fair | Guest column squeezed to ~70px (name/phone one word per line, Approve/Decline stack); column order differs from design; No-show/Complete one-tap; special request easy to miss; 12 hourly capacity rows; modal `loading` tied to any busy action | Min widths + nowrap actions + second line; design column order; confirms; highlighted request; compact capacity | P1 |
| 35 | Booking drawers (New booking, Setup) | Owner/Manager | Good | Setup discards unsaved edits silently; Cancel with arrow; phone not checked client-side | Unsaved-changes prompt; plain Cancel | P2 |
| 36 | Party Hall `/admin/party-hall` | Owner/Manager | Good | No selected-row highlight; "Quotation sent" chip vs "Quote sent" badge; "New" blue here, amber for orders; up to 7 stacked full-width actions; double heading in drawer; generic "Confirm" | Selected row; one vocabulary/colour; primary next step + "More"; single heading; specific confirm labels | P2 |
| 37 | Payments / refunds / reconciliation `/admin/payments` | Owner/Manager | Good (too technical) | Raw provider errors and webhook names shown; "Open order/enquiry" doesn't open that record; table squeezes with panel open; refund modal dismissible while sending; error tone for "needs attention" | Plain summary + details disclosure; deep-link to record; hide columns with panel; lock modal while busy; warning tone | P2 |
| 38 | `/admin/menu`, `/admin/customers`, `/admin/reports`, `/admin/settings` (sidebar targets, 4 routes) | Owner/Manager | Weak (dead ends) | No `page.tsx`; customer 404 inside customer shell | Admin-shell placeholder "Not available yet" + back link, or hide items until built. The screens themselves = [Future feature] | **P0** |

**Total:** 26 customer + 12 admin/kitchen rows = **38 rows / 41 screens** (row 38 covers 4 routes).
Dev-only `/dev/admin-shell` and `/dev/components` and the generated `opengraph-image` were excluded.

---

## C. Visual consistency

| Area | Finding | Evidence |
|---|---|---|
| Colour tokens | All 20 match the spec. Duplicate aliases `gold-soft`/`brand-gold-soft` and `green-soft`/`brand-green-soft` both in use. 4 raw hex values. | `globals.css:19-20`; `Button.tsx:22`, `QuantitySelector.tsx:14`, `WhatsAppButton.tsx:23`, `DietMarker.tsx:17` |
| Typography | H4 should be Inter 22/600 but 26 sites use Playfair 22/700. Drawer title 22/700 (spec 28/600). Money in Playfair in cart, checkout, item detail and board. No line-height tokens for caption/price. Ad-hoc tracking; `text-[40px]`, `text-[11px]`. | `Modal.tsx:70,131`, `CartView.tsx:152,164,210`, `CheckoutView.tsx:247,281,295`, `ItemDetail.tsx:148`, `OrdersBoard.tsx:174,305` |
| Status vocabulary | Tracking has its own status map ("Declined"), the rest use `lib/status.ts` ("Rejected"). "New" is amber for orders and blue for hall. "Quotation sent" vs "Quote sent". REJECTED/EXPIRED → "Lost", shown to customers. | `OrderTrackingView.tsx:23-32`, `lib/status.ts`, `EnquiriesBoard.tsx:22`, `BookingsView.tsx:37,57` |
| Cards | No Card primitive. 55 hand-rolled cards in 31 files, 13 radius/padding/shadow combinations. | grep `rounded-* border border-line bg-white` |
| Alerts/notices | ~12 ad-hoc `bg-error-bg`/`bg-warning-bg` boxes, 3 local `Notice`, inline banners. `FormError` used only 5 times. No warning/success alert variant. | `CheckoutView.tsx:355`, `BookTableView.tsx:352`, `PartyHallView.tsx:327`, `CartView.tsx:91,118`, `contact/page.tsx:69` |
| Chips/tabs | `Chip`, `CategoryChip`, AccountNav chips, `TimeChip`; 4 invalid `role="tablist"` containers. | `MenuBrowser.tsx:176`, `AccountContext.tsx:47`, `CheckoutView.tsx:304`, `OrdersBoard.tsx:147`, `BookingsBoard.tsx:161`, `EnquiriesBoard.tsx:117`, `PaymentsBoard.tsx:195` |
| Buttons | Save is gold (3 places) and green (7 places). Cancel is outline ×5, ghost ×1, and has an arrow once. No `active:` pressed state anywhere. Outline/ghost disabled uses opacity instead of the spec style. 36 raw icon buttons; `IconButton` unused. | `Button.tsx`, `SetupDrawer.tsx`, `HallSetupDrawer.tsx`, `NewBookingDrawer.tsx:83` |
| Inputs | 7 hand-rolled inputs bypass `Field`. Focus switches the border 1px → 2px (layout shift). | `MenuBrowser.tsx:101,116`, `CouponField.tsx:49`, `ItemDetail.tsx:114`, `StaffLoginForm.tsx:11`, `SearchFilter.tsx:52`, `OtpInput.tsx:76` |
| Dialogs | Four reason-dialog implementations with different footer layouts. | `OrdersBoard.tsx:343`, `BookingsBoard.tsx:217`, `EnquiryPanel.tsx:262`, `ui/ConfirmDialog` |
| Label/value rows | 5 local helpers (Row ×2, Field, Stat, Detail); drawer `Section` ×2; `Step` ×3. | see §G |
| Skeletons | 41 raw `animate-pulse` uses in 23 files; `Skeleton` primitive has 0 production uses. | |
| Arbitrary values | 150 in 53 files (`h-[33px]` chip, `h-[35px]` sm button, `h-[57px]` app bar, `border-[1.5px]`, `leading-[1.2]`). | |
| Icons | Consistent set; sizes 14–28 plus one off-scale 30. | `OrderTrackingView.tsx:128` |
| Placeholders | Honest and consistent, but one pale-green tile style everywhere (hero, promos, map, gallery). | `HomeSections.tsx`, `contact/page.tsx:38`, `PartyHallView.tsx:177,297` |
| Badges | Single source, text always carries meaning. Dot is a square (`rounded-[1px]`); spec says a 6px circle. | `Badge.tsx` |
| Price format | Spec shows `₹ [Price]` with a space; code renders `₹200`. Needs a decision. | `COMPONENT-SPECS.md:69` |

---

## D. Premium design recommendations

### D.1 Preserved (do not change)

These are the approved brand tokens:
- Forest green `#3F7256`.
- Deep green and green-700.
- Gold `#FBD034` and gold hover.
- Warm white `#FFFDF8` (body).
- Cream `#F6F1E9`.
- Charcoal `#292D29`.
- Line `#E5DFD4`.
- Veg/non-veg markers.
- The Inter + Playfair Display pairing.
- Radius scale 4/8/12/16/24.
- Shadows sm/md/lg.
- The z-index scale.
- The 248px deep-green admin sidebar with gold active item.
- Header, footer and app-bar structure.
- The honest "coming soon / not configured" approach.

### D.2 Proposed token adjustments (each needs approval; none changes a brand colour)

| Token / rule | Current | Proposed | Why | Contrast after |
|---|---|---|---|---|
| New `--color-text-muted` | captions use `grey #8A8F89` | `#676C66` for text; keep `#8A8F89` for borders, icons and disabled only | AA failure on 133 text uses | 5.37 white / 4.77 cream |
| Warning text | `#B7791F`-family on warning-bg (3.97) | `#8F5E0F` | Badge text "New", "Approval" fails | 4.98 |
| Success text | on success-bg 4.41 | `#287047` | Badge text fails at 13px | 5.24 |
| Focus ring on light surfaces | gold (1.48:1), green/40 (1.78:1) | solid green or ink 2px ring + 2px offset on light; gold only on deep green | WCAG 1.4.11 | ≥ 3:1 |
| `--color-danger-hover` | raw `#A33024` | token | remove raw hex | – |
| Aliases | `gold-soft` + `brand-gold-soft`, `green-soft` + `brand-green-soft` | keep one name each | drift | – |
| Line heights | none for caption/price | `caption` 1.4, `price` 1.2 | consistency | – |
| Component heights | `h-[33px]`, `h-[35px]`, `h-[57px]` | `--size-chip`, `--size-btn-sm`, `--size-appbar` tokens | tokenise | – |
| Input border `#E5DFD4` on white | 1.33:1 | flag only; [Designer sign-off] | approved-spec choice, below 3:1 | – |

### D.3 Typography decisions [Designer sign-off]

- **H4.** Follow the spec (Inter 22/600) at the 26 Playfair sites, *or* amend the spec to Playfair. Recommendation:
  Playfair for page/section and card titles on the customer site (it reads more premium); Inter 22/600 for admin
  column and panel titles. Document whichever is chosen in COMPONENT-SPECS.
- **Money.** Always Inter 700 with tabular figures (`PriceDisplay` already does this). The Playfair ₹ glyph
  renders thin and odd.
- **Drawer title:** Playfair 28/600 per spec.

### D.4 Premium direction (all visual-only unless marked)

1. **Branded placeholder system.** One `BrandPlaceholder` with deep-green and cream variants, a subtle line
   pattern, the CG monogram and an optional caption. It replaces the pale-green tile. Sections with no data
   collapse instead of showing near-empty cards. No stock or AI photography is to be presented as the restaurant.
2. **Rhythm and density.**
   - Consistent section spacing (customer: 80/64/48px desktop/tablet/mobile).
   - Grids centre or cap their width when there are fewer than 3 items.
   - Cards use one Card primitive (radius 12, padding 20/24, shadow-sm on raised cards).
3. **Hierarchy of actions.** One filled primary per view. Secondary actions are outline or ghost. Destructive
   actions sit behind a divider or menu.
4. **Status choreography (customer).**
   - Success, warning and error tones match the actual state.
   - The pickup code is promoted at READY.
   - Arrival is shown as a success chip with a timestamp.
5. **Motion (§J step 9).**
   - 150–250ms ease-out enter and exit for dialogs, drawers (slide), toasts and dropdowns.
   - Pressed state on buttons (`active:` translate-y 1px or a darker shade).
   - Hover lift on food cards to match CategoryCard.
   - Add-to-cart button success tick plus a cart-badge bump.
   - Everything stays behind the existing `prefers-reduced-motion` guard, with the spinner kept visible under
     reduced motion.
6. **Kitchen density mode.**
   - Larger type, bold quantities, darker meta text.
   - An elapsed-time chip computed on the client from `placedAt`, with neutral, amber and red stages.
     The fixed defaults are proposed as 10 and 20 minutes; making them configurable is a [Future feature].
   - 48px actions.
   - A 3-column tablet layout with independently scrolling columns.

---

## E. Before / after for the important screens

These are text descriptions only. No mockups were produced, and none are implied.

### E.1 Home

**Before:**
- Flat mint hero block with a caption.
- One category card and one pick card sit left-aligned with large gaps.
- Visit Us is a full-width card with one row.

**After:**
1. [Visual] Branded deep-green or cream placeholder with monogram in the hero and promos, until [Owner content]
   photos arrive.
2. [Visual] Category and pick rows centre and cap their width when there are fewer than 3 items. The row is hidden
   when there are 0 items (already true for picks).
3. [Visual] Visit Us becomes a two-column card: details, plus a brand panel or map when coordinates exist.
4. [Visual] The cart badge is hidden when the count is 0.
5. [Interaction] Add-to-cart shows a button success state and the cart badge bumps.

### E.2 Menu (mobile)

**Before:**
- No cart access from the app bar.
- Two chip rows that both start with "All".
- Sort is hidden.
- Full-grid live announcements for screen readers.

**After:**
1. [Interaction] Cart icon with count in the app bar.
2. [Visual] The diet chip reads "Any diet"; the category row keeps "All".
3. [Interaction] Sort is available in a compact select.
4. [Interaction] Screen readers hear only "N dishes".
5. [Visual] FoodCard hover lift on desktop. The unavailable state uses an outline CTA and states unavailability
   once.

### E.3 Item detail (mobile)

**Before:**
- The sticky bar shows an active stepper next to a disabled "Add".
- The reason text is hidden under the bar.
- No safe-area padding.

**After:**
1. [Interaction] While ordering is closed, the bar shows "Ordering opens soon" and the stepper is disabled.
2. [Visual] Safe-area padding on the sticky bar.
3. [Visual] Count badge on the photo cart button.
4. [Visual] Money set in Inter.
5. [Interaction] Success feedback on add.

### E.4 Cart and checkout

**Before:**
- Duplicate coupon IDs.
- Playfair totals.
- Off-screen errors on mobile.
- Mobile subtitles hidden.
- Mobile summary lacks item lines.

**After:**
1. [Interaction] Unique IDs (`useId`).
2. [Visual] Inter tabular totals.
3. [Interaction] Scroll and focus the first error after Place Order.
4. [Visual] Step subtitles shown on mobile; the closed reason shown beside Place Order.
5. [Interaction] Collapsible "Your order" item list on mobile; "Clear cart" with an undo toast.

### E.5 Order tracking

**Before:**
- A green "Waiting" hero when payment has failed.
- Red reassurance copy.
- Stale arrival hint.
- Grey "Arrival noted".
- Pickup code below the timeline.

**After:**
1. [Visual] Hero tone follows the state: warning for payment failed, success for READY.
2. [Visual] Neutral-tone "No money was taken" copy; "Failed" shown once.
3. [Visual] "Arrival noted · 7:42 pm" success chip; the hint is hidden after arrival.
4. [Visual] Pickup code promoted to the top card at READY.
5. [Interaction] Gentle transitions on live status changes. One customer status map shared with
   `/account/orders`.

### E.6 Account bookings

**Before:** Staff words ("Approval", "Lost"); only "#N" can be clicked.

**After:**
1. [Visual] Customer labels, e.g. "Awaiting confirmation", "Confirmed", "Not available", "Closed".
2. [Interaction] The whole card is a link.
3. [Visual] Upcoming and past groups.
4. [Visual] Card primitive.
5. [Visual] Consistent title font.

### E.7 Admin shell and navigation

**Before:**
- Four sidebar items lead to the customer 404.
- A "Loading…" flash on every navigation.
- Dead bell.
- No skip link.

**After:**
1. [Interaction] Placeholders inside the admin shell ("Menu management is not available yet") with a back link,
   or the items are hidden until built. No permission change either way.
2. [Interaction] A persistent admin layout or shell skeleton, so the sidebar never disappears.
3. [Visual] Bell hidden until notifications exist.
4. [Interaction] Skip link to `<main>`.
5. [Visual] Top-bar meta counts ("3 active · Pickup only") using data the page already has.

### E.8 Overview

**Before:** "—" KPI cards and "No live orders" while orders exist.

**After:**
1. [Visual] Honest "Not connected yet" state with links to Orders, Bookings and Party Hall.
2. [Visual] The KPI cards are not shown as zero or blank.
3. [Visual] The stale comment is corrected.
4. [Future feature] Live KPIs and today's lists from existing endpoints. New aggregation endpoints and revenue
   figures need their own approval.
5. [Visual] The spec §5.5 Party hall panel slot is shown in the same "not connected" style.

### E.9 Kitchen board

**Before:**
- 14px light items and 12px grey times.
- No order age.
- Notes only in the drawer.
- 35px buttons.
- 2×2 grid at 1024px.

**After:**
1. [Visual] Items at 18–20px, bold "2×" quantities, darker meta text.
2. [Visual] Elapsed-time chip with neutral, amber and red stages.
3. [Interaction] A "Note" flag and option summary on the card. **Needs the board API to expose
   `hasNote`/options: API change, separate approval.**
4. [Visual] 48px actions, 44px chips.
5. [Visual] 3 columns at 1024–1279 with "Picked up" collapsed; columns scroll independently. Optional new-order
   sound and a tab-title count [Interaction].

### E.10 Admin bookings

**Before:** Guest column ~70px; actions wrap; special request hidden in a grey caption.

**After:**
1. [Visual] Min width on the Guest column; actions `nowrap`.
2. [Visual] Design column order: Time, Guest, Guests.
3. [Visual] Booking number, source and request move to a second line.
4. [Visual] Special request shown as a highlighted chip.
5. [Interaction] Confirmations for No-show and Complete; compact capacity list.

### E.11 Admin payments

**Before:**
- Raw provider errors and webhook names.
- "Open order" does not open the record.
- Table squeezes with the panel open.

**After:**
1. [Visual] Plain-language summary; technical details in a disclosure.
2. [Interaction] Deep link opens the specific order or enquiry when it is reachable. Viewing past orders outside
   today's board is a [Future feature].
3. [Visual] Hide the Created and Method columns while the panel is open.
4. [Interaction] Refund modal cannot be dismissed while sending.
5. [Visual] Warning tone for "needs attention"; "Needs check" label.

---

## F. Priority classification (P0–P3)

**Definitions:**
- **P0** = dead end, launch blocker, or a WCAG AA failure across most screens.
- **P1** = visible defect or major premium gap on a key flow.
- **P2** = noticeable polish or consistency issue.
- **P3** = minor or refactor-only.

### P0 — 6

| ID | Item | Type |
|---|---|---|
| P0-1 | Admin Menu/Customers/Reports/Settings fall through to the customer 404. Add admin placeholders or hide the items (screens = [Future feature]) **— Resolved in Step 2** | Interaction |
| P0-2 | Text contrast: muted text token, warning and success text (133 + ~45 uses) | Visual **— Resolved in Step 1; verified in Step 8** (axe colour-contrast: 0 failures on every route at nine widths) |
| P0-3 | Focus rings: gold on light surfaces (1.48:1), FoodCard green/40 (1.78:1) | Visual **— Resolved in Step 1; verified in Step 8** (keyboard focus ring checks in admin-shell, kitchen and the Step 8 sweep) |
| P0-4 | Mobile menu has no cart access. Blocking once ordering opens **— Resolved in Step 3** | Interaction |
| P0-5 | WhatsApp FAB (`z-(--z-fab)`, bottom-right) will cover mobile sticky CTAs once a number is configured **— Resolved in Step 3** | Interaction |
| P0-6 | Policy pages empty while checkout/login say "you agree to…". [Owner content] blocker before real orders; UI part is prose styling (P2-13) | Content |

### P1 — 28

| ID | Item |
|---|---|
| P1-1 | Customer status labels for table bookings and party hall (`/account/bookings` shows "Approval", "Lost") **— Resolved in Step 3** |
| P1-2 | One status vocabulary: tracking map vs `lib/status.ts`; "Quote sent"/"Quotation sent"; "New" colour **— Resolved in Step 3** |
| P1-3 | Money in Inter tabular (₹ in Playfair in cart, checkout, item, board) **— Partly resolved in Step 3** (customer screens (cart, checkout, item, totals, account orders, party hall packages) use Inter tabular money; the admin order board is Step 7) **— Admin part resolved in Step 6** (order board and drawer totals in Inter) |
| P1-4 | Safe-area padding on every mobile sticky bar (item, cart, checkout, tracking, contact, booking) **— Resolved in Step 3** |
| P1-5 | Tracking: stale arrival hint; "Arrival noted" success chip **— Resolved in Step 3** |
| P1-6 | Tracking: payment-failed hero tone and copy **— Resolved in Step 3** |
| P1-7 | Tracking: promote the pickup code at READY **— Resolved in Step 3** |
| P1-8 | `/account/orders`: "Pay now" for PENDING_PAYMENT (links to the existing tracking/payment flow) **— Resolved in Step 3** |
| P1-9 | Checkout mobile: scroll and focus the first error **— Resolved in Step 3** |
| P1-10 | Item detail mobile sticky bar when ordering is closed **— Resolved in Step 3** |
| P1-11 | Duplicate coupon IDs (`useId`) **— Resolved in Step 3** |
| P1-12 | `BrandPlaceholder` system; collapse empty sections (home, promos, contact map, hall gallery) **— Resolved in Step 3** |
| P1-13 | Add-to-cart feedback (button state, badge bump) **— Partly resolved in Step 3** (button shows "Added" with a tick next to the toast; the cart-badge bump is motion (Step 9)) **— Resolved in Step 9** (the cart badge pulses once when the count goes up; not on page load; none with reduced motion) |
| P1-14 | Admin shell remount / "Loading…" flash (admin layout or shell skeleton) **— Resolved in Step 2** |
| P1-15 | Admin bookings table column squeeze and column order **— Resolved in Step 6** |
| P1-16 | Overview: honest "not connected" states (live data = [Future feature]) **— Resolved in Step 6** |
| P1-17 | Kitchen readability (type size, bold quantities, muted text) **— Resolved in Step 7** |
| P1-18 | Kitchen elapsed-time / urgency chip (client-side, fixed thresholds) **— Partly resolved in Step 7** (elapsed time from placedAt on every active card, neutral; amber/red stages need agreed thresholds: business decision) |
| P1-19 | Kitchen notes/options flag on cards. **Requires API change: separate approval** **— Not done in Step 7** (needs the API change; notes stay in the order drawer, now highlighted) |
| P1-20 | Kitchen touch targets 44–48px **— Resolved in Step 7** (48px actions, 44px column tabs and order-number target) |
| P1-21 | Kitchen tablet layout at 1024px (3 columns, independent scroll) **— Resolved in Step 7** (three active columns from 768px, Picked up below; columns scroll on their own) |
| P1-22 | Invalid ARIA tablists ×4 → real Tabs or `role=group` **— Resolved in Step 2** |
| P1-23 | Admin skip link; hide the dead Notifications bell ×2 **— Resolved in Step 2** |
| P1-24 | Toasts: error toasts persist or pause on hover/focus; cap the stack; mobile position so they don't cover controls **— Partly resolved in Step 2** (errors persist, timers pause on hover/focus; toast position unchanged) |
| P1-25 | `Alert` primitive (info/success/warning/error) replacing ~12 ad-hoc boxes and 3 `Notice` **— Partly resolved in Step 2** (`Alert` built, `FormError`/`InfoBanner` use it; screen-level boxes not yet replaced) |
| P1-26 | Button pressed and spec-disabled states; adopt `IconButton` (36 raw buttons); one Save/Cancel rule **— Partly resolved in Step 2** (pressed + spec disabled states, `IconButton` variants; raw icon buttons and the Save/Cancel rule on screens not yet migrated) |
| P1-27 | Menu mobile: "Any diet" vs "All", mobile sort **— Resolved in Step 3** |
| P1-28 | About page brand band until [Owner content] **— Resolved in Step 3** |

### P2 — 38

| ID | Item |
|---|---|
| P2-1 | Home grids with fewer than 3 items; two-column Visit Us **— Resolved in Step 3** |
| P2-2 | Menu `aria-live` announces count only **— Resolved in Step 3** |
| P2-3 | Sticky desktop category nav **— Resolved in Step 3** |
| P2-4 | FoodCard unavailable state (outline CTA, single message) and hover lift **— Resolved in Step 3** |
| P2-5 | Item detail mobile cart button count badge **— Resolved in Step 3** |
| P2-6 | Cart: undo for Clear cart; 44px Remove target **— Resolved in Step 3** |
| P2-7 | Step subtitles visible on mobile (checkout, book-a-table) **— Resolved in Step 3** |
| P2-8 | Checkout: closed reason by the button; mobile item list and coupon **— Resolved in Step 3** |
| P2-9 | Tracking: READY step success treatment; live transitions **— Partly resolved in Step 3** (a reached "Ready" step shows as done; live status transitions are motion (Step 9)) **— Resolved in Step 9** (timeline and hero colours ease over 200ms when a live status update arrives) |
| P2-10 | Customer SessionGate skeleton instead of "Loading…" **— Resolved in Step 3** |
| P2-11 | Typography decision: H4 ×26, drawer title, line heights [Designer sign-off] |
| P2-12 | Contact map placeholder styling **— Resolved in Step 3** |
| P2-13 | Policy prose typography **— Resolved in Step 3** |
| P2-14 | `/unauthorized` audience copy and `<h1>`; `error.tsx` keeps site chrome **— Resolved in Step 3** |
| P2-15 | Customer chip and sm-button targets (33/35px) **— Resolved in Step 8** (chips and small buttons keep their 33/35px look; an invisible ::before makes the tap area 44px) |
| P2-16 | Modal, Drawer and Toast enter/exit motion **— Resolved in Step 9** (dialogs rise, drawers slide from their edge, the backdrop fades; enter 200ms, exit 150ms; toasts enter only, see the Step 9 report; none with reduced motion) |
| P2-17 | Booking seating radio semantics; TimeSlotPicker roving tabindex **— Resolved in Step 3** |
| P2-18 | Account bookings: whole card clickable **— Resolved in Step 3** |
| P2-19 | Role-based admin landing (`adminHomeFor`) |
| P2-20 | Mobile admin drawer shows all permitted items [Designer sign-off] **— Resolved in Step 2** |
| P2-21 | Mobile drawer user menu shows name **— Resolved in Step 2** |
| P2-22 | Confirmations for Pause orders, No-show, Complete **— Resolved in Step 6** |
| P2-23 | Kitchen new-order alert (optional sound, tab title count) **— Not done in Step 7** (sound / tab-title alert is new functionality) |
| P2-24 | Admin bookings: special request highlighted **— Resolved in Step 6** |
| P2-25 | Setup drawers: unsaved-changes warning |
| P2-26 | Party Hall admin: action hierarchy, selected row, label/colour alignment **— Resolved in Step 6** |
| P2-27 | Payments deep-links to the specific record |
| P2-28 | Payments plain-language errors with a details disclosure **— Resolved in Step 6** |
| P2-29 | Payments table columns while the panel is open **— Resolved in Step 6** |
| P2-30 | Refund modal locked while sending **— Resolved in Step 6** |
| P2-31 | Shared `ReasonDialog` (4 implementations) **— Resolved in Step 6** |
| P2-32 | `Card`, `DescriptionList`, `FormStep` primitives **— Partly resolved in Step 2** (`Card` built and used by admin panels/stat cards; other screens later; Step 5: shared `FormStep` replaces the three local step cards) |
| P2-33 | Adopt `Skeleton` (41 sites); spinner under reduced motion **— Partly resolved in Step 2** (`Skeleton` used by DataTable and StatCard; other screens later) **— Spinner part resolved in Step 9** (under reduced motion loops run once: the spinner rests as a still ring, skeletons as a cream block; raw skeleton sites look identical and were left as they are) |
| P2-34 | `SearchInput`; migrate 7 hand-rolled inputs; ring-based focus **— Partly resolved in Step 2** (shared `Field` focus has no layout shift; the 7 hand-rolled inputs not yet migrated) |
| P2-35 | Stacked-safe modal scroll lock; Drawer `aria-describedby` **— Resolved in Step 2** |
| P2-36 | `EmptyState` heading level prop **— Resolved in Step 2** |
| P2-37 | Overview spec §5.5 panel slots and actions **— Resolved in Step 6** |
| P2-38 | Hall gallery hidden / facts layout when there are no photos **— Resolved in Step 3** |

### P3 — 25

| ID | Item |
|---|---|
| P3-1 | Hide cart badge at 0 **— Resolved in Step 3** |
| P3-2 | Login alignment, active nav state, success micro-state |
| P3-3 | About "→" arrows → icon **— Resolved in Step 3** |
| P3-4 | 404 popular links |
| P3-5 | Policy "contact the restaurant" link **— Resolved in Step 3** |
| P3-6 | Verified phone as read-only row **— Resolved in Step 4** |
| P3-7 | Book-a-table sticky bar up to `lg` **— Resolved in Step 5** |
| P3-8 | One filled button on booking and enquiry pages **— Resolved in Step 3** |
| P3-9 | Booking no-phone fallback styling **— Resolved in Step 5** |
| P3-10 | Party Hall "Selected" state; closed state menu link **— Resolved in Step 3** |
| P3-11 | Account overview tiles, thumbnails, upcoming/past grouping |
| P3-12 | Staff login `Field` inputs, show-password **— Partly resolved in Step 8** (shared `Field` inputs with linked errors and required markers; show-password is new functionality, not added) |
| P3-13 | Admin top-bar meta counts (search = [Future feature]) |
| P3-14 | Orders board: reject reason reset, picked-up noise, column title font, drawer retry **— Resolved in Step 6** |
| P3-15 | Bookings: modal loading scope, compact capacity, button size, Cancel arrow, client phone check **— Partly resolved in Step 6** (dialog busy state scoped, smaller walk-in button; capacity list and drawer Cancel arrow unchanged) |
| P3-16 | Party Hall: double heading, sticky panel overflow, setup button in banner, specific confirm labels **— Resolved in Step 6** |
| P3-17 | Payments: warning tone, "Needs check", clear `?payment=` **— Resolved in Step 6** |
| P3-18 | Tokenise arbitrary values, remove raw hex and alias tokens |
| P3-19 | Icon size scale (remove 30) |
| P3-20 | Tooltip Esc and `aria-describedby` (unused today) **— Resolved in Step 2** |
| P3-21 | Checkbox/radio spec border; RadioGroup card border shift **— Partly resolved in Step 2** (card border shift fixed; native checkbox/radio border still the browser default) |
| P3-22 | Price format "₹ 200" vs "₹200" decision |
| P3-23 | Consistent admin refresh behaviour |
| P3-24 | `MinimalHeader` "temporary" resolved |
| P3-25 | Badge dot circle per spec **— Resolved in Step 2** |

**Totals: P0 6 · P1 28 · P2 38 · P3 25 = 97 items.**

**Status after Phase 9.5 Step 2 (2026-11-13):** 10 items resolved (P0-1, P1-14, P1-22, P1-23, P2-20, P2-21, P2-35, P2-36, P3-20, P3-25) and 7 partly resolved (P1-24, P1-25, P1-26, P2-32, P2-33, P2-34, P3-21). See [PREMIUM-UI-UX-STEP-2-REPORT.md](PREMIUM-UI-UX-STEP-2-REPORT.md).

**Status after Phase 9.5 Step 3 (2026-11-13):** 35 customer-website items resolved (P0-4, P0-5, P1-1, P1-2, P1-4, P1-5, P1-6, P1-7, P1-8, P1-9, P1-10, P1-11, P1-12, P1-27, P1-28, P2-1, P2-2, P2-3, P2-4, P2-5, P2-6, P2-7, P2-8, P2-10, P2-12, P2-13, P2-14, P2-17, P2-18, P2-38, P3-1, P3-3, P3-5, P3-8, P3-10) and 3 partly resolved (P1-3, P1-13, P2-9). P0-6 (policy text) still needs the owner's content. See [PREMIUM-UI-UX-STEP-3-REPORT.md](PREMIUM-UI-UX-STEP-3-REPORT.md).

**Status after Phase 9.5 Step 4 (2026-11-13):** ordering and checkout. P3-6 resolved. Most ordering findings were already resolved in Step 3; Step 4 adds refinements that were not separate audit rows (checkout progress ticks, 44px quantity touch areas, option cards without border jump, plain-language payment failure reasons, pickup-time error association, order number on mobile). See [PREMIUM-UI-UX-STEP-4-REPORT.md](PREMIUM-UI-UX-STEP-4-REPORT.md).

**Status after Phase 9.5 Step 5 (2026-11-13):** table booking and party hall. P3-7 and P3-9 resolved; P2-32 further (shared `FormStep`). See [PREMIUM-UI-UX-STEP-5-REPORT.md](PREMIUM-UI-UX-STEP-5-REPORT.md).

**Status after Phase 9.5 Step 6 (2026-11-13):** admin. Resolved: P1-3 (admin part), P1-15, P1-16, P2-22, P2-24, P2-26, P2-28, P2-29, P2-30, P2-31, P2-37, P3-14, P3-16, P3-17; partly: P3-15. Deferred: P2-19 (landing after login – touches the sign-in flow), P2-25 (unsaved-changes warning in setup drawers), P2-27 (opening a specific order from Payments needs a new order view), P3-13 (top-bar meta counts), P3-23 (refresh behaviour). See [PREMIUM-UI-UX-STEP-6-REPORT.md](PREMIUM-UI-UX-STEP-6-REPORT.md).

**Status after Phase 9.5 Step 7 (2026-11-13):** kitchen. Resolved: P1-17, P1-20, P1-21; partly: P1-18 (neutral order age; urgency stages need agreed thresholds). Not done: P1-19 (needs an API change), P2-23 (new functionality). See [PREMIUM-UI-UX-STEP-7-REPORT.md](PREMIUM-UI-UX-STEP-7-REPORT.md).

**Status after Phase 9.5 Step 8 (2026-11-13):** responsive and accessibility. Resolved: P2-15; partly: P3-12; P0-2 and P0-3 verified. A WCAG 2.2 AA sweep (axe-core) of every route as guest, customer, manager and kitchen staff at nine widths found and fixed: accessible names that did not contain the visible text, description-list markup, placeholder text contrast for unavailable dishes, a non-scrollable read-only drawer, missing focus on the first form error, and a signed-in header overflow at 1024px. Still open: P2-16 (dialog motion: new decorative animation), the input border contrast (designer sign-off) and the content / business decisions (P0-6, P2-11, P3-22). See [PREMIUM-UI-UX-STEP-8-REPORT.md](PREMIUM-UI-UX-STEP-8-REPORT.md).

**Status after Phase 9.5 Step 9 (2026-11-14):** motion and visual polish. Resolved: P1-13, P2-9, P2-16; P2-33 spinner part. Dialog, drawer, menu and toast entrances; a cart-badge pulse; a 2px hover lift on food, category and account cards; one 150ms colour transition for every link and button; pressed states on selection tiles and side navigation. All motion is 250ms or less and is switched off with reduced motion. Still open: the input border contrast (designer sign-off) and the content / business decisions (P0-6, P2-11, P3-22). See [PREMIUM-UI-UX-STEP-9-REPORT.md](PREMIUM-UI-UX-STEP-9-REPORT.md). Step 1 (design foundation) resolved the contrast and focus-ring items P0-2 and P0-3; see [design/DESIGN-FOUNDATION.md](design/DESIGN-FOUNDATION.md).

---

## G. Shared component plan

Shared work comes first because most screen issues come from a few shared files.

| # | Component / file | Change | Fixes | Reach |
|---|---|---|---|---|
| G1 | `globals.css` tokens | Muted text, warning/success text, danger hover, focus-ring rules, size tokens, line heights, alias cleanup | P0-2, P0-3, P3-18 | 48+ files, all routes |
| G2 | `lib/status.ts` | Customer variants for tableBooking and partyHall; tracking uses the shared map; one colour per meaning | P1-1, P1-2 | ~24 files |
| G3 | `ui/Button`, `ui/IconButton` | Pressed state, spec disabled, `IconButton` variants (gold/green/outline) and sm 36 | P1-26 | 55 + 36 sites |
| G4 | `ui/Alert` (new) | 4 tones, optional action; replaces ad-hoc boxes and `Notice` ×3 | P1-25 | ~15 files |
| G5 | `ui/Tabs` (new) or `Chip` group | Correct ARIA; replace `CategoryChip` and the AccountNav chip copy | P1-22 | 6 screens |
| G6 | `ui/Card`, `ui/DescriptionList`, `ui/FormStep` (new) | Card variants plain/padded/raised; label/value rows; numbered step card | P2-32 | 55 + 8 sites |
| G7 | `ui/BrandPlaceholder` (new) | Deep-green/cream monogram placeholder; replaces photo tiles | P1-12, P2-12, P2-38 | home, contact, hall, about |
| G8 | `ui/Modal` / `Drawer` / `ConfirmDialog` / `ReasonDialog` (new) | Motion, stacked-safe scroll lock, `aria-describedby`, busy lock, spec title | P2-16, P2-30, P2-31, P2-35 | ~20 files |
| G9 | `ui/Toast` | Persist errors, pause on hover, stack cap, position, motion | P1-24 | global |
| G10 | `ui/Skeleton`, `ui/Spinner` | Adopt everywhere; reduced-motion behaviour | P2-33, P2-10 | 23 files |
| G11 | `ui/Field` + `SearchInput` (new) | Ring focus without border shift; migrate 7 inputs | P2-34 | 7 files |
| G12 | `ui/Money` / `PriceDisplay` | Single money renderer (Inter tabular), format decision | P1-3, P3-22 | ~8 files |
| G13 | `layout/StickyActionBar` (new) | Safe-area padding, FAB coordination, reason slot | P1-4, P0-5, P1-10 | 6 screens |
| G14 | Admin shell (`app/admin/layout.tsx` new or shell skeleton) + `AdminHeader` | Persistent shell, skip link, bell hidden, meta slot, admin not-found / placeholders | P0-1, P1-14, P1-23 | all admin |
| G15 | `EmptyState` | Heading level prop, optional brand placeholder | P2-36 | 22 files |
| G16 | `food/FoodCard`, `menu/MenuAppBar` | Hover lift, unavailable state, focus ring; cart action | P0-4, P2-4 | menu, home |
| G17 | Kitchen card (`OrdersBoard` card subcomponent) | Density mode, age chip, 48px actions, tablet grid | P1-17…P1-21 | kitchen |

---

## H. Responsive and accessibility findings

### H.1 Responsive

Breakpoints: `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1440 (`md:` used 356 times, `lg:` 151 times).

**How each width was assessed.** Evidence comes from code inspection plus the existing captures:
- `responsive.mjs` captured **390 and 1440** on 24 routes.
- Phase screenshots include mobile and desktop.

**Widths 360, 430, 768, 1024, 1280 and 1920 were not freshly captured for this audit.** The findings below for
those widths are inferred from the code and are listed for verification in §K.

| Width | Findings |
|---|---|
| 360 | Highest risk: sticky bars plus the FAB, 2-chip filter rows, the admin bookings table (stacked mobile cards are used below `md`, so lower risk), and long dish names on cards. Must be captured. |
| 390 | Captured. The issues listed in §B apply: menu cart access, item sticky bar overlap, checkout off-screen errors, admin toasts covering tabs. |
| 430 | Same layouts as 390; no breakpoint between them. Verify the safe-area handling on iPhone Pro Max class devices. |
| 768 | `md` switch: desktop step subtitles appear; book-a-table summary drops below the form while the mobile bar is hidden (P3-7); admin tables switch from cards to tables. |
| 1024 | `lg`: admin sidebar 248px. The kitchen board falls to a 2×2 grid with Ready below the fold (P1-21). Checkout and cart switch to two columns. |
| 1280 | `xl`: Party Hall side panel becomes sticky (below this it is a drawer); the payments table squeezes with the panel open (P2-29). |
| 1440 | Captured; matches the design frames. |
| 1920 | Not captured. Check the container maximum width and that the hero and grids don't stretch; the admin board columns get very wide. |

**Gaps in the responsive e2e suite.** `e2e/responsive.mjs` does not cover:
- `/admin` and `/admin/orders`
- the 5 `/account/*` sub-pages
- `/menu/[category]`
- `/terms` and `/refund-policy`

It also skips elements inside `p, li, dd, label` when checking overflow. `docs/FRONTEND.md:66` still says 17 pages.

### H.2 Accessibility (WCAG 2.2 AA)

**Contrast, computed:**

| Pair | Ratio | Result |
|---|---|---|
| grey `#8A8F89` on white / warm white / cream | 3.30 / 3.24 / 2.93 | **Fail** for text (133 uses, incl. DataTable headers) |
| warning on warning-bg / on white | 3.97 / 4.43 | **Fail** |
| success on success-bg | 4.41 | **Fail** at 13px |
| gold focus ring on light surfaces | 1.48 | **Fail** 1.4.11 |
| FoodCard green/40 focus ring | 1.78 | **Fail** 1.4.11 |
| input border `#E5DFD4` on white | 1.33 | Below 3:1, from the approved spec ([Designer sign-off]) |
| ink on warm white / cream / gold | 13.76 / 12.44 / 9.44 | Pass (spec claims ≈11:1 for ink on gold; actual is 9.44, still a pass) |
| white on brand green / deep green | 5.60 / 12.54 | Pass |
| gold on deep green | 8.46 | Pass |
| error / info on their backgrounds | 4.68 / 5.32 | Pass |

**Other checks:**
- **Pass:**
  - Global `:focus-visible` outline.
  - All icon buttons labelled.
  - All form labels associated.
  - Native `<dialog>` focus handling.
  - `prefers-reduced-motion` guard.
  - `lang="en"`.
  - Customer skip link.
  - `aria-current` in navigation.
  - Toggle is `role=switch`.
- **Defects:**
  - Invalid `role="tablist"` ×4 (P1-22).
  - No admin skip link (P1-23).
  - Dead bell ×2 (P1-23).
  - Error toasts auto-dismiss after 5s (P1-24).
  - Duplicate IDs in coupon (P1-11).
  - TimeSlotPicker radios without arrow keys (P2-17).
  - Seating chips `aria-pressed` in a radiogroup (P2-17).
  - Menu `aria-live` too broad (P2-2).
  - `EmptyState` heading-level skips; no `<h1>` on `/unauthorized` (P2-14, P2-36).
  - Tooltip not Esc-dismissable (P3-20, unused).
- **Touch targets:**
  - The 24px AA minimum is met everywhere (the quantity stepper `sm` is exactly 24px).
  - Below the 44px best practice: chips 33px, sm buttons 35px, favourite 36px, footer social links 34px,
    mobile cart "Remove" link.
  - On the kitchen board this is treated as P1 (P1-20); elsewhere P2 (P2-15).

---

## I. Missing assets and business content

**Nothing here may be invented, sourced from stock, or AI-generated and presented as the restaurant.** Each item
needs the owner. Until it arrives, the UI keeps its honest placeholders and empty states (improved per P1-12).

| # | Item | Used on | Blocking? |
|---|---|---|---|
| 1 | Privacy, Terms, Refund/Cancellation policy text | `/privacy`, `/terms`, `/refund-policy`, checkout and login consent | **Yes, before real orders (P0-6)** |
| 2 | Hero signature-dish photography | Home hero | No (branded placeholder) |
| 3 | Restaurant interior / exterior photos | Home, About, Contact | No |
| 4 | Party Hall photos (gallery) | `/party-hall` | No (gallery hidden) |
| 5 | Category images and per-dish photos | Home categories, menu cards, item detail | No |
| 6 | Real menu: categories, dishes, descriptions, prices, diet type, portions, add-ons, prep times, "Special Picks" | Menu, home | Yes, for ordering |
| 7 | Full address, latitude/longitude, phone, WhatsApp number, email, opening hours | Header, footer, Contact, Visit Us, map, directions, booking fallbacks | Yes, for contact and maps |
| 8 | About story and copy | `/about` | No |
| 9 | Announcement / offer text, social links | Header bar, footer | No |
| 10 | Genuine guest reviews (with consent) | Home testimonials (hidden until provided) | No |
| 11 | Logo variants (light/dark, monochrome, square) and social/OG artwork | OG image, favicon, placeholders | No (current logo works) |
| 12 | GST, packaging charges, coupon definitions | Cart/checkout bill | Yes, for ordering |
| 13 | Table booking and Party Hall configuration (hours, capacity, packages, prices, advance rules) | Booking and hall pages | Yes, those features stay disabled until supplied |
| 14 | Business decision to enable online ordering and (later) live payments | Ordering, payments | Yes; live payments remain disabled |
| 15 | Designer decisions: H4 font, price format, mobile admin drawer scope, input border contrast, account/about layouts (no approved design exists for these) | §D.3, P2-11, P2-20, P3-22 | Needed before those items |

**Data housekeeping.** This is not a UI task, and it needs separate approval. Screenshots show "E2E Test …"
fixtures. Before launch, test menu fixtures must be removed and the 68 generated test customer accounts handled.
**Do not delete** order #28 or its payment/refund history, the audit history, or the Owner account.

---

## J. Implementation sequence

The suggested order is kept, with three adjustments that suit this codebase:

- **(a)** Accessibility token fixes move to step 1. They live in the same token file, and doing them later would
  mean re-touching every screen.
- **(b)** The P0 admin dead ends and dead controls are handled in step 2 together with the admin shell
  primitive. They are small, they are the most visible defect for the Owner, and they don't depend on screen work.
- **(c)** The responsive-suite gaps close in step 8, *before* motion, so motion is added on verified layouts.

Each step ends with the step's tests green before the next starts. Each step is a separate approval checkpoint if
preferred.

| Step | Scope | Items |
|---|---|---|
| 1 | **Design foundation and tokens.** Muted text and status text tokens, focus-ring rules, size tokens, line heights, alias/raw hex cleanup; typography decision recorded | P0-2, P0-3, P3-18, P3-25, P2-11 (after sign-off) |
| 2 | **Shared components.** Alert, Tabs, Card/DescriptionList/FormStep, BrandPlaceholder, Money, StickyActionBar, Button/IconButton states, Toast, Modal/Drawer/ReasonDialog (without motion yet), Skeleton, SearchInput, EmptyState; `lib/status.ts` customer labels; admin shell layout, admin placeholders/not-found, skip link, bell | G1–G15, P0-1, P1-1, P1-2, P1-14, P1-22–P1-26 |
| 3 | **Customer website.** Home, About, Contact, Policies, 404/error/unauthorized, menu and item | P0-4, P0-5, P1-3, P1-12, P1-27, P1-28, P2-1–P2-5, P2-12–P2-14 |
| 4 | **Ordering and checkout.** Cart, checkout, tracking, account orders | P1-4–P1-11, P1-13, P2-6–P2-10 |
| 5 | **Table booking and Party Hall** (customer side) plus account bookings | P2-7, P2-17, P2-18, P2-38, P3-7–P3-10 |
| 6 | **Admin dashboard.** Overview, bookings, party hall, payments, login, mobile drawer | P1-15, P1-16, P2-19–P2-22, P2-24–P2-30, P2-37 |
| 7 | **Kitchen interface.** Density, age chip, targets, tablet layout, alerts; P1-19 only if the API change is approved separately | P1-17–P1-21, P2-23 |
| 8 | **Responsive and accessibility corrections.** Close the e2e coverage gaps, all 8 widths, remaining a11y items, touch targets | P2-15, P2-35, P2-36, H.1 |
| 9 | **Motion, micro-interactions and final polish.** Dialog, drawer and toast motion, pressed states, hover lift, add-to-cart bump, status transitions; remaining P3 | P2-16, P1-13 (motion part), P3-* |
| 10 | **Full regression and visual verification** (§K) | — |

---

## K. Acceptance criteria, and testing and verification plan

### K.1 Global acceptance criteria

1. No change to business rules, APIs, schemas, migrations, permissions, authentication, payment configuration,
   environment files or `designs/`, unless separately approved (for example P1-19).
2. Brand tokens in §D.1 are unchanged; only the token additions and adjustments in §D.2 that were approved.
3. Accessibility:
   - All text pairs ≥ 4.5:1 (≥ 3:1 for large text).
   - Focus indicators and UI boundaries ≥ 3:1 (except the input border, pending designer sign-off).
   - No invalid ARIA.
   - Admin skip link present.
4. Navigation:
   - No navigation link leads to a 404.
   - No control without behaviour.
   - Staff never see the customer shell inside admin flows.
5. Customers never see staff vocabulary; one status label per state across all customer screens.
6. Mobile layout:
   - Every mobile sticky bar respects the safe area.
   - Nothing covers it, including the WhatsApp FAB once it is configured.
7. Every screen keeps its loading, empty, error and "not configured" states. No invented data, photos, reviews,
   prices, hours or policy text appear anywhere.
8. Motion is ≤ 250ms, respects `prefers-reduced-motion`, and the spinner stays visible.
9. Responsive:
   - No horizontal overflow at 360/390/430/768/1024/1280/1440/1920 on every route in §B.
   - Kitchen board: all active columns visible at 1024 and 1280.
10. Kitchen:
    - Items ≥ 18px.
    - Primary actions ≥ 44px.
    - Order age visible on every active card.
11. All existing tests pass, and new tests cover the changed behaviour.

### K.2 Testing and verification plan

**No test may create a real Razorpay order, payment or refund. No additional refunds are to be attempted.**
Payment flows use the existing `FakeRazorpay` (Java), `e2e/fake-razorpay.mjs` with CDP Checkout interception,
and Razorpay disabled in test properties (`TestIsolationTest` guards this). Live payments stay disabled.
`fixtures.mjs` protections for order #28 and real-Razorpay orders stay in place.

| Area | How |
|---|---|
| Frontend unit/component | Vitest (currently 120). Add tests for status labels (customer vs admin), Alert, Tabs (ARIA), Toast persistence, StickyActionBar, Money, admin placeholders, kitchen age chip |
| Backend regression | `./mvnw test` (currently 233) after every step. No backend change is expected; P1-19 only if separately approved |
| TypeScript | `tsc --noEmit` clean |
| ESLint | `next lint` / eslint with zero errors |
| Production build | `next build` standalone succeeds; CSP unchanged (`src/lib/csp.ts`, `csp.test.ts`) |
| Browser e2e | Existing suites (ordering, booking, hall, payments 13 checks, csp-razorpay) run on an isolated DB with fixtures |
| Responsive | Extend `e2e/responsive.mjs` to all §B routes, including admin, account sub-pages, category, terms, refund; 8 widths; overflow check including `p, li, dd, label`; keep the CSP violation scan |
| Visual regression | Before/after screenshot sets per step into `docs/design/screenshots/phase-9.5/` (new folder, not `designs/`), compared against `design-reference/*` |
| Accessibility | axe-core scan per route in the e2e run (zero serious/critical); keyboard-only walkthrough of cart → checkout → tracking, booking, hall enquiry, admin board; screen-reader spot check (NVDA) for tabs, toasts, dialogs |
| Customer workflows | Browse → item → cart → checkout (closed and open-in-test states) → tracking states incl. payment failed/retry (mocked) → account pages |
| Admin workflows | Login per role; every sidebar link (no 404); bookings approve/decline/no-show/complete with confirms; hall quote/payment panel; payments list, panel, refund dialog **with mocked gateway only** |
| Kitchen workflows | Kitchen-staff login landing, board at 1024/1280/tablet, accept → preparing → ready → handover with code |
| Auth and permissions | Customer OTP (test mode), staff sessions, expired-session banners, `/unauthorized` per audience; sidebar items per role unchanged |
| Payments and refunds | Mocked only: success, failure, retry, partial refund, stale checkout, reconciliation view. Verify that only presentation changed |
| Data safety | Before/after DB check: order #28, its 1 payment, 4 transactions, 8 refunds, 14 webhooks, 1 reconciliation report, audit history, Owner account and `accepting_orders=false` unchanged |

### K.3 Risks to existing functionality

| Risk | Mitigation |
|---|---|
| Token changes ripple across every screen | Step 1 alone, followed by a full screenshot comparison |
| Admin layout refactor (P1-14) changes the session gate and remount behaviour, which could affect auth redirects and live board subscriptions | Dedicated tests for redirects, session expiry and WebSocket reconnect; keep `AdminPage` API compatible |
| Replacing ad-hoc dialogs/alerts could drop states (busy, error mapping) | Component tests for each migrated call site; migrate one board at a time |
| Status label changes could break e2e selectors that match text | Update selectors to roles/test ids in the same step |
| Payments UI changes near the refund flow | Presentation-only; refund dialog idempotency and validation untouched; mocked gateway tests |
| Sticky bar / FAB changes may hide a CTA at some width | 8-width responsive run with overflow and overlap checks |
| Hiding sidebar items vs placeholders could be read as a permission change | Placeholders keep `permissions.ts` unchanged; hiding is presentation-only and needs the owner's choice |
| Motion could hurt kitchen readability or accessibility | Reduced-motion guard; no motion on the kitchen board except a non-blinking age colour change |
| P1-19 needs an API change | Excluded unless separately approved |

---

*End of report. Implementation of any item requires explicit approval.*

**Phase 9.5 closed (2026-11-14):** approved by the owner after the Step 10 final review. See [PREMIUM-UI-UX-STEP-10-FINAL-REPORT.md](PREMIUM-UI-UX-STEP-10-FINAL-REPORT.md) for the deferred findings and the decisions still open.
