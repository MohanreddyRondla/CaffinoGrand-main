# Customer homepage: alignment and motion pass — report

Date: 2026-11-16. Scope: structure, styling and motion only. No content, route or business logic changed.
Verified on the demo site with `apps/web/e2e/ui-alignment-check.mjs` (read-only) at 375, 768, 1024 and 1440px.

## 1. Misalignments found: cause and fix

| # | What was off | Root cause | Fix |
|---|---|---|---|
| 1 | Card footers at different heights in one row (77, 79 and 99px) | The price block grew when "was ₹X  Save ₹Y" wrapped, and "Save ₹200" could break in two | Footer is a grid `1fr auto`, pinned with `margin-top:auto`, with a border-top. The price block has a fixed 64px height (price + two lines); "was" and "Save" never break inside themselves |
| 2 | Button dropped under the price on some cards | `flex-wrap` footer, and labels of different lengths ("Add to Cart", "Choose options") | Every action is a fixed 112 × 40 box; labels are "Add" and "Customize" ("View" when ordering is closed). The quantity stepper uses the same 112 × 40 box |
| 3 | Action buttons 35px high, chevron squashed to 1px | The button's own size classes (`h-btn-sm`, `px-4`) came later in the stylesheet than the card's `h-10` / `px-2` | Card sets its height and padding as overrides |
| 4 | Arrows sat on top of the first and last cards | Arrows were centred on the content edge (half over the card), and the row bled past the content on desktop | From 1024px the row is exactly the content width; arrows sit in the gutter 12px outside the cards, at half the photo height. Below 1024px (and on touch) there are no arrows |
| 5 | Edge fade band appeared in the middle of a card | The fade was an overlay positioned at the content edge while the track ran to the screen edge | Replaced by a `mask-image` on the track itself, only on a side that has more cards |
| 6 | Arrow scroll distance landed between cards | It scrolled 80% of the width | Scrolls (card + gap) × the number of cards that fit |
| 7 | Card widths depended on each list item | Width was set per `<li>` in a flex row | Track is a grid: `grid-auto-flow: column`, one `auto-cols` width (220 / 260px), rows stretched |
| 8 | "See all" link wrapped under the subtitle; chips spacing varied | Header was a wrapping flex row | One grid (`1fr auto`, end-aligned) for every section: eyebrow 8 title 8 subtitle 16 chips, 32 to the content |
| 9 | Category grid: 9 + 5 tiles, last row left-aligned | Free-wrapping flex row of fixed-width tiles | Seven per row on desktop (14 = two full rows); a shorter last row is centred. Labels reserve two lines |
| 10 | Banners: text vertically centred, different button positions | Text column used `justify-center` and fixed pixel widths | Equal grid columns, 220px minimum height, 32px padding, button pinned to the bottom |
| 11 | Offer cards: two-line titles and wrapped prices changed card height | `line-clamp-2` title, centre-aligned price row | `grid-auto-rows: 1fr`, one-line title with ellipsis, price / was / Save on one baseline |
| 12 | Location: map and info card different widths, radius and height | `1.35fr / 1fr` columns, 16px radius, different min-heights | Two equal columns, stretched, 360px minimum, 24px radius, buttons pinned to the bottom |
| 13 | Photo zoom and card lift snapped instead of easing | Two unlayered rules (`.image-fade`, `.product-card`) overrode the components' own transition classes, so `scale` had no transition at all | One explicit transition list per element, defined in one place (see §2) |
| 14 | Eyebrow text below AA contrast on cream (found by the scan, introduced in the first pass) | `#9a6a00` on `#f6f1e9` is 4.3:1 | New `--color-brand-gold-ink` `#835a00` (5.4:1) |

## 2. Motion rebuild

Tokens (in `apps/web/src/app/globals.css`, the project's single token file; the motion guard test reads it, so a
separate `motion.css` was not created): `--ease-smooth`, `--ease-out-expo`, `--ease-spring`.

- No `transition: all` anywhere; every transition lists its properties.
- Card hover: rises 4px over 300ms. The deep shadow is on `::after` and only its opacity changes; `box-shadow` is
  no longer animated. Mouse / trackpad only (`hover: hover` and `pointer: fine`); the lift is off with reduced motion.
- Photo: zooms to 1.05 over 700ms inside its own clipped, rounded wrapper; fades in over 300ms when loaded, after a
  1.4s shimmer.
- Buttons: 1px lift and gold shadow on hover, `scale(.97)` over 120ms when pressed, arrow slides 3px.
- Add → stepper: same 112px box, fades in from 95% (no width or display animation). Cart badge pops with the spring curve.
- Scroll entrance: 700ms on `--ease-out-expo`, observer `rootMargin 0 0 -10% 0`, threshold 0.15, once; staggers of
  70ms capped at six. Hidden state is only ever set by script, so content is visible without it.
- Carousel: native smooth scrolling, `overscroll-behavior-x: contain`, drag with a short glide that settles on a card.
- Header: `backdrop-filter: blur(12px)`, 85% background and shadow after 8px of scroll (250ms); nav underline
  scales from the left over 300ms.

## 3. Verification (measured in the browser)

| Check | 375 | 768 | 1024 | 1440 |
|---|---|---|---|---|
| Logo, hero, section titles, first card, footer share one left edge | 16px | 32px | 120px | 120px |
| Card width (all 8 rows) | 220 | 260 | 260 | 260 |
| Card heights equal within every row | yes | yes | yes | yes |
| Footers on one line within every row; footer height | 77 | 77 | 77 | 77 |
| Every card action | 112×40 | 112×40 | 112×40 | 112×40 |
| Photo ratio | 4:3 | 4:3 | 4:3 | 4:3 |
| Arrows over a card | none shown | none shown | 0 | 0 |
| Sideways page scroll / elements outside the page | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Layout shift after load (CLS) | 0 | 0 | 0 | 0 |
| Categories per row | scroller | scroller | 7 + 7 | 7 + 7 |

At 1440px: hovered card `translate 0 -4px`, shadow layer opacity 1, photo scale 1.05; card transitions
`translate, border-color` (300ms), photo `opacity 300ms, scale 700ms`. While hovering and scrolling: 60 fps average,
worst frame 16.8ms, no frame over 33ms.

Other results: unit suite 369 tests pass; TypeScript and ESLint clean; `e2e/premium-menu-check.mjs` 8 checks, 0
problems (includes no overflow at 320–2560px on four pages, accessibility scan, reduced motion).

Limits of this verification:
- The frame figures are `requestAnimationFrame` samples in an automated desktop browser, not a DevTools
  Performance recording, and not a phone.
- The "outline every element" pass was done by measurement (every element's box against the page edges), not by eye.
- The production build was not re-run (it needs the dev server stopped).
- `e2e/ordering.mjs` and `e2e/payments.mjs` had their wording updated but were not run (they need the e2e database).
- Only the homepage was measured in detail; the menu page uses the same card and passed the overflow and scan checks.

## 4. Tests changed, and why

The brief changed three behaviours that tests pinned. The tests were updated to the new specification, not loosened:
- `motion-step9.test.tsx`: card hover was "2px + `hover:shadow-md`"; now asserts 4px, shadow on `::after`,
  inside the hover/fine-pointer and no-preference queries, and no `transition: all`.
- `menu.test.tsx`: link name "Choose options: …" is now "Customize: …".
- `reveal.test.tsx`: added a test that arrows move by whole cards; the existing ones still pass (fallback when a
  card cannot be measured).
- `e2e/ordering.mjs`, `e2e/payments.mjs`: card wording.

## 5. Not done, or done differently

- Badge pop is 250ms, not 350ms: the project's motion rule caps interaction feedback at 250ms.
- Reduced motion turns all motion off (existing project rule and test) instead of keeping a 150ms fade.
- No hero float, wishlist heart, "dot flies to the cart" or button ripple (the first two were declined earlier;
  the last two were optional).
- Hover lift on the mobile menu list rows (the "row" card layout) is unchanged.

## 6. Files

`apps/web/src/app/globals.css`, `components/food/FoodCard.tsx`, `FoodImage.tsx`, `QuantitySelector.tsx`,
`CategoryCard.tsx`, `components/cart/OrderableFoodCard.tsx`, `components/ui/Carousel.tsx`,
`components/layout/PageParts.tsx` (SectionHeader), `CustomerHeader.tsx`, `CustomerFooter.tsx`,
`components/home/HomeSections.tsx`, `MenuCollections.tsx`, `lib/reveal.ts`; tests as in §4;
new `e2e/ui-alignment-check.mjs`. Screenshots: `docs/design/screenshots/ui-alignment/` (32 files, four widths).
