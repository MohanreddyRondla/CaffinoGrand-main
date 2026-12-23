# Caffino Grand – Component Specs (measured)

Extracted from the approved design exports. All sizes are px. Colours are hex (the HTML export writes them as 8-digit `#rrggbbFF`; alpha FF dropped here). "h" = rendered height. "not designed" = no evidence in any source file.

## Source notes

| Section | Source |
|---|---|
| 1 Foundations | `1 - Foundations.html` (screens `foundations / colour`, `typography`, `spacing-radius-elevation`, `favicon-app-icon`), `00 Foundations.pdf` p1–3 |
| 2 Atoms | `02 Atoms.pdf` p1–16 (vector geometry parsed from the PDF content streams), cross-checked against instances in `2 - Customer Website.html` / `3 - Admin Dashboard.html` CSS |
| 3 Molecules | `03 Molecules.pdf` p1–10 (p3, p5, p10 are rasterised because of shadows, so values come from the HTML instances), HTML screens: Home, Menu, Cart, Checkout, Book a Table, Party Hall, Order Tracking, Overlays |
| 4 Organisms | `04 Organisms.pdf` p1–12 (customer site only), `2 - Customer Website.html` (Home/Menu/Mobile Menu Drawer/Overlays), `3 - Admin Dashboard.html` (Admin – Overview/Orders/Settings/Menu, Admin Orders – Mobile, Admin Mobile Menu, Drawers, Overlays) |
| 5 Screens | `div.cg-screen[data-name]` frames in the HTML exports |

Notes on reading the PDFs: inside (clipped) strokes render at 2x in the PDF, so a PDF stroke of 2 = 1px border, 3 = 1.5px, 4 = 2px. The HTML CSS confirms these widths. Radii from the PDF are estimates and were rounded to the nearest token.

---

## 1. Foundations

### 1.1 Colour tokens (verified, all match "Known so far")

| Token (Penpot) | Name | Hex |
|---|---|---|
| color.base.green.500 | Forest Green (primary) | #3F7256 |
| color.base.green.900 | Forest Green Deep | #173A2A |
| color.base.green.700 | Secondary Green | #2B5A42 |
| color.base.green.100 | Green Soft | #E4EEE8 |
| color.base.gold.500 | Golden Yellow | #FBD034 |
| color.base.gold.600 | Gold Hover | #E6B91A |
| color.base.gold.100 | Gold Soft | #FEF5D2 |
| color.base.neutral.0 | White | #FFFFFF |
| color.base.neutral.50 | Warm White (page bg) | #FFFDF8 |
| color.base.neutral.100 | Light Cream | #F6F1E9 |
| color.base.neutral.300 | Border | #E5DFD4 |
| color.base.neutral.500 | Grey | #8A8F89 |
| color.base.neutral.700 | Charcoal Soft | #555A55 |
| color.base.neutral.900 | Deep Charcoal (text) | #292D29 |
| status success / bg | | #2E7D4F / #E5F3EA |
| status warning / bg | | #A86A12 / #FDF1DC |
| status error / bg | | #C0392B / #FCEAE8 |
| status info / bg | | #2563A8 / #E7F0FA |
| food veg | | #1E8E3E |
| food non-veg | | #B3261E |

Rule printed on the sheet: "Never put white text on gold." Contrast notes: charcoal on gold ≈ 11:1, white on forest green ≈ 5.6:1, white on deep green ≈ 12:1.
Other colours seen: WhatsApp button uses success green #2E7D4F (not WhatsApp brand green). Footer divider #2B5A42.

### 1.2 Typography (from the type sheet; confirmed in screens)

| Style | Font | Size / line-height | Weight | Letter-spacing | Use |
|---|---|---|---|---|---|
| Display | Playfair Display | 56 / 1.1 | 700 | -0.5px (hero instance) | Home hero headline (desktop) |
| H1 | Playfair Display | 44 / 1.15 | 700 | -0.25px | Page titles (page header), tablet hero |
| H2 | Playfair Display | 36 / 1.2 | 700 | 0 | Section titles, promo titles, KPI values, mobile hero |
| H3 | Playfair Display | 28 / 1.25 | 600 | 0 | Card titles (Visit Us, testimonial), admin page title, drawer title, menu category title |
| H4 | Inter | 22 / 1.3 | 600 | 0 | Food card name, form section titles, panel titles, mobile app bar title |
| Body Large | Inter | 18 / 1.6 | 400 | 0 | Hero supporting text, drawer nav labels |
| Body | Inter | 16 / 1.55 | 400 | 0 | Nav links, input text, section subtitles |
| Body Small | Inter | 14 / 1.5 | 400 | 0 | Card descriptions, summary rows, footer links |
| Label | Inter | 13 / 1.3 | 600 | 0.2px | Field labels, chips, badges, small buttons |
| Overline | Inter | 12 / 1.3 | 600 | 2px, UPPERCASE | "RESTAURANT · DINING · CELEBRATIONS", "ADMIN" |
| Button | Inter | 16 / 1.2 | 600 | 0 | Large buttons |
| Card/item title (Inter) | Inter | 16 / 1.2 | 600 | 0 | Service title, category title, row titles |
| Price | Inter | 20 / 1.2 | 700 | 0 | Food card price, line total |
| Price Large | Inter | 28 / 1.2 | 700 | 0 | "Total payable" |
| Caption | Inter | 12 / 1.4 | 400 | 0 | Helper text, meta, breadcrumbs, table head |

Price format in all designs: `₹ [Price]` (rupee sign, space, value).

### 1.3 Spacing scale
`4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96` ("8-point system. 4 and 12 exist for tight UI only."). Screens also use 2, 6, 10, 14, 20, 56, 72 (see components).

### 1.4 Radius tokens
| Token | Value |
|---|---|
| radius.sm | 4 |
| radius.md | 8 |
| radius.lg | 12 |
| radius.xl | 16 |
| radius.2xl | 24 |
| radius.full | 999 (pill) |

### 1.5 Elevation (exact box-shadow CSS)
| Token | CSS |
|---|---|
| shadow.sm | `0px 1px 3px 0px #292D2914` (= rgba(41,45,41,0.08)) |
| shadow.md | `0px 4px 16px 0px #292D291A` (= rgba(41,45,41,0.10)) |
| shadow.lg | `0px 12px 32px 0px #292D2924` (= rgba(41,45,41,0.14)) |

Usage: sm = food card, category card, order-summary card; md = service strip, Visit Us card, booking/enquiry summary, toast, drawer, mobile bottom bars; lg = WhatsApp floating button.

### 1.6 Frames, containers, breakpoints
No breakpoint tokens or grid specs are designed. Derived from the frames:

| Frame | Width | Side padding | Content width |
|---|---|---|---|
| Customer desktop | 1440 | 120 | 1200 |
| Customer tablet | 768 | 32 | 704 |
| Customer mobile | 390 | 16 (hero 20, footer 20) | 358 |
| Admin desktop | 1440 x 900 | sidebar 248 + content padding 32 | 1128 (main 1192) |
| Admin mobile | 390 | 16 | 358 |
| Mobile drawers | 300 wide (844 tall) | 20 (customer) / 16 (admin) | |
| Admin side drawers | 480 wide | 24 | 432 |

### 1.7 Favicon / app icon
Sizes listed: 16, 32, 48 (favicon.ico bundles 16/32/48), 180 (apple-touch-icon), 192, 512 (android-chrome). Browser tab title: "Caffino Grand – A Grand Dining Experience". Home-screen name: "Caffino Grand".

### 1.8 Iconography
Outline icons, 2px stroke, round caps/joins (Lucide-style). Sizes used: 14, 16, 18, 20, 22, 24, 28, 32. `01 Icons.pdf` is empty, so there is no named icon list beyond the layer names (map-pin, clock, tag, arrow-right, search, user, shopping-cart, heart, image, shopping-bag, table, cake, cloche, star, phone, instagram, facebook, youtube, whatsapp, minus, plus, chevron-down, check, x-circle, info, calendar, users, utensils, home, menu, close, bell, dashboard, receipt, chart, settings, credit-card, car, scooter, trash, edit).

---

## 2. Atoms

### 2.1 Button
Layout: inline-flex, center/center, gap 8, radius 8 (md), label + trailing arrow-right icon (all designed buttons carry a trailing icon).

| Size | Height | Padding (x / y) | Label | Icon |
|---|---|---|---|---|
| lg (default) | 48 | 24 / 14 | Inter 16/600, lh 1.2 | 20 |
| sm | 35 | 16 / 9 | Inter 13/600, ls 0.2px, lh 1.3 | 16 |
| lg tall variant ("Call restaurant") | 52 | 24 / 14 | 16/600 | 24 |

| Variant | Default | Hover | Disabled |
|---|---|---|---|
| Primary (gold) | bg #FBD034, text/icon #292D29 | bg #E6B91A, text #292D29 | bg #E5DFD4, text/icon #8A8F89 |
| Secondary (green) | bg #3F7256, text/icon #FFFFFF | bg #2B5A42, text #FFFFFF | bg #E5DFD4, text #8A8F89 |
| Outline (green) | transparent, border 1.5px #3F7256, text #3F7256 | bg #E4EEE8, border 1.5px #3F7256, text #3F7256 | transparent, border 1.5px #E5DFD4, text #8A8F89 |
| Outline on dark (gold) | transparent, border 1.5px #FBD034, text #FFFFFF (used on #173A2A) | border #FBD034, text #FBD034 | border 1.5px #8A8F89, text #8A8F89 |

Atom sheet sizes: lg 127x48 / sm 99x35 with label "Button". Pressed, focus-ring and loading states: not designed.

> **Built states (Phase 9.5 Step 2, not from a design):** pressed = 1px downward nudge plus the hover fill (primary #E6B91A, secondary #173A2A, outline/ghost #D3E3DA); no movement with reduced motion. Disabled follows the table above for every variant (fill or border #E5DFD4, text #8A8F89) instead of a fade; danger disabled matches primary. Focus = the global 2px ring (deep green on light surfaces, gold on green). Loading = spinner, label kept, `aria-busy`, clicks blocked (no double submission). Icon-only buttons: see 2.2. Full-width buttons are used in summary cards, mobile hero and drawers.
Examples: "Order Food" (primary lg), "Book a Table" / "Book Party Hall" (outline on dark lg), "View Full Menu" (outline green lg), "Add to Cart" (primary sm), "Apply" (outline green lg, min-width 122), "Reject" (outline green sm), "Accept"/"Mark ready"/"Handed over" (primary sm), "Pause new orders" (outline green sm), "Unavailable"/"I've arrived" disabled (bg #E5DFD4, text #8A8F89).

### 2.2 Icon button (circular)
| Size | Diameter | Icon |
|---|---|---|
| lg | 44 | ~20 (inferred from glyph) |
| sm | 36 | 18 |

| Variant | Fill | Border | Icon colour |
|---|---|---|---|
| Gold | #FBD034 | none | #292D29 |
| Green | #3F7256 | none | #FFFFFF |
| Outline | transparent / #FFFFFF | 1px #E5DFD4 | #292D29 |
| Ghost | none | none | #292D29 |

Instance: food-card favourite = 36x36, bg #FFFFFF, border 1px #E5DFD4, heart icon 18 stroke #292D29, positioned top 11 / right 13. Hover/active/disabled: not designed. Filled (favourited) heart: not designed.

> **Phase 9.5 Step 2:** the `IconButton` component now has these sizes (md 44, sm 36) and variants (ghost, outline, secondary = green, primary = gold), each for light or dark (deep-green) surfaces; label required (accessible name, no duplicate tooltip). Existing hand-built icon buttons on individual screens move to it in later steps.

### 2.3 Status badge / pill
Pill, radius 999, padding 4 / 10, gap 6, h 25. Dot 6x6 circle in text colour. Label Inter 13/600, ls 0.2px, lh 1.3.

> **Phase 9.5:** the dot is now a 6px circle as specified (it was a square). Success and warning text use `success-ink` #287047 / `warning-ink` #8F5E0F for WCAG AA (Step 1).

| Tone | Bg | Text + dot |
|---|---|---|
| Success | #E5F3EA | #2E7D4F |
| Warning | #FDF1DC | #A86A12 |
| Error | #FCEAE8 | #C0392B |
| Info | #E7F0FA | #2563A8 |
| Status (neutral) | #F6F1E9 | #555A55 |
| Brand | #E4EEE8 | #3F7256 |
| Accent | #FEF5D2 | #292D29 |

All labels used in screens:

| Label | Tone | Where |
|---|---|---|
| Accepting orders | Success | Admin top bar (every admin page) |
| Confirmed | Success | Admin bookings, overview, party hall |
| Ready | Success | Admin overview live orders |
| New (order) | Warning | Admin overview live orders |
| New (party enquiry) | Info | Admin overview, party hall |
| Preparing (admin) | Info | Admin overview live orders |
| Preparing (customer) | Warning | Order Tracking desktop/mobile |
| Approval | Warning | Table bookings (overview, list, mobile) |
| Follow up | Warning | Party enquiries |
| Quote sent | Warning | Admin party hall |
| Seated | Info | Admin table bookings |
| No-show | Error | Admin table bookings |
| Lost | Status | Admin party hall |
| Coming soon | Status | Admin settings (delivery) |
| Self pickup | Status | Order cards |
| Drive-in | Accent | Order cards |
| Enquiry received | Info | Enquiry Sent page |
| Sample placeholder | Accent | Testimonial |
| [Category] | Brand | Item Detail |
| Kanban column counts "[n]" | Warning (New), Info (Preparing), Success (Ready), Status (Picked up) | Admin Orders |

Discrepancy: "Preparing" is Warning on the customer tracker but Info in admin.

### 2.4 Veg / Non-veg marker
16x16 box, radius 4, border 1.5px, transparent fill.
- Veg: border #1E8E3E, centred dot 8x8 #1E8E3E.
- Non-veg: border #B3261E, filled triangle 10x9 #B3261E.
Placed before item name with gap 8.

### 2.5 Text input / form field
| Part | Spec |
|---|---|
| Field stack | column, gap 6: label, input, helper |
| Label | Inter 13/600, ls 0.2px, #292D29 |
| Input box | h 48, bg #FFFFFF, border 1px #E5DFD4, radius 8, padding 12 / 16, gap 12, align center |
| Value / placeholder | Inter 16/400 lh 1.55; placeholder #8A8F89; entered value #292D29 |
| Helper | Inter 12/400 lh 1.4, #8A8F89 |
| Atom width | 320 (fills its column in screens) |

| State | Box |
|---|---|
| Default | border 1px #E5DFD4, bg #FFFFFF |
| Focus | border 2px #3F7256 (also used on Login mobile input) |
| Error | border 1.5px #C0392B; helper text replaced by error message, Inter 12, #C0392B ("Error message goes here") |
| Disabled | bg #F6F1E9, border 1px #E5DFD4, placeholder #8A8F89 |

Phone prefix variant: `+91` (Inter 16/400 #292D29), then a 1x24 divider #E5DFD4, then placeholder "10-digit mobile number"; gaps 12. In most screens the prefix is just inline text in the placeholder ("+91 [Mobile number]").

### 2.6 Select
Same box as input (h48, r8, padding 12/16) with chevron-down 20, stroke #555A55, right-aligned. Placeholder "Select an option". States identical to input (default / focus 2px #3F7256 / error 1.5px #C0392B / disabled #F6F1E9). Sort select on Menu desktop: width 220, value "Sort: Recommended". Open/listbox state: not designed.

### 2.7 Textarea
Not designed. Multi-line fields ("Special request", "Requirements", "Message", "Note for the kitchen", "Description") use the single-line 48px input with a helper like "Max 500 characters".

### 2.8 Checkbox
20x20, radius 4. Unchecked: bg #FFFFFF, border 1.5px #8A8F89. Checked: bg #3F7256, border #3F7256, white check (2px stroke). Disabled, indeterminate, label pairing: not designed.

### 2.9 Radio
20x20 circle. Unselected: bg #FFFFFF, border 1.5px #8A8F89. Selected: border 1.5px #3F7256 + inner dot 10x10 #3F7256. Label gap 8 (Veg/Non-veg radios: radio, marker, label Inter 14/400 #292D29). Disabled: not designed.

### 2.10 Toggle / switch
Track 36x20, radius 999, padding 2. Knob 16x16 circle #FFFFFF.
- On: track #3F7256, knob right (justify end).
- Off: track #8A8F89, knob left.
Used in Admin Settings rows, Admin Menu table, Add-menu-item drawer, Admin Orders mobile bottom bar. Disabled: not designed.

### 2.11 Chip / filter chip (also date pill, seating, event type, admin tabs)
Pill radius 999, padding 8 / 16, gap 6, h 33, label Inter 13/600 ls 0.2px.
- Default: bg #FFFFFF, border 1px #E5DFD4, text #292D29.
- Selected: bg #3F7256, border 1px #3F7256, text #FFFFFF.
Hover / disabled: not designed. Row gap between chips 8 (Menu desktop toolbar gap 12).
Labels seen: All / Veg only / Non-veg / Available now (menu); Today / Tomorrow / [Date 3..7] (dates); No preference / [Seating area n]; As soon as possible (~[prep time] min) / Schedule for later; All ([n]) / Self pickup / Drive-in / Scheduled (admin orders); New ([n]) / Preparing / Ready (admin mobile tabs).

### 2.12 Quantity stepper
Container: bg #FFFFFF, border 1px #3F7256, radius 8, padding 4, gap 4. Buttons: bg #E4EEE8, radius 4, minus/plus icon stroke #3F7256. Value: Inter 16/600 #292D29, width 28, centred.

| Size | Container | Buttons | Icon |
|---|---|---|---|
| lg | 108x40 | 32x32 | 18 |
| sm | 92x32 | 24x24 | 16 |

Disabled / min-reached: not designed.


> **Phase 9.5 Step 4:** the visible buttons keep their designed size (lg 32, sm 24); each has an invisible 44×44 touch area. Pressed: fill #E5DFD4.
### 2.13 OTP digit box
48x56, radius 8, bg #FFFFFF, digit Inter 22/600. Gap 10 between boxes (6 digits).
- Empty: border 1px #E5DFD4, placeholder "–" #8A8F89.
- Filled: border 1px #8A8F89, digit #292D29.
- Focus: border 2px #3F7256.
- Error: border 1.5px #C0392B, digit #C0392B.

### 2.14 Time slot
Column, centred, radius 8, border 1px, padding 10 / 16, gap 2, h 59, min-width ~85 (auto width). Time Inter 16/600 lh 1.2, status Inter 12/400 lh 1.4. Grid: flex-wrap, gap 8.

| State | Bg | Border | Text |
|---|---|---|---|
| Available | #FFFFFF | #E5DFD4 | #292D29 |
| Selected | #3F7256 | #3F7256 | #FFFFFF |
| Booked | #F6F1E9 | #E5DFD4 | #8A8F89 |
| Needs approval | #FEF5D2 | #FBD034 | #292D29 |

Legend (Book a Table): 12x12 swatches radius 4 border 1px #E5DFD4 + label Inter 12 #555A55, gap 6, items gap 16: Available #FFFFFF / Selected #3F7256 / Needs approval #FDF1DC / Full #F6F1E9.
Discrepancies: the legend says "Full" while the slot says "Booked"; the legend's "Needs approval" swatch is #FDF1DC (warning bg) while the slot is #FEF5D2 (gold soft).

### 2.15 Link
- Nav link (on dark): Inter 16/400 lh 1.55, #FFFFFF; active #FBD034 plus 24x2 #FBD034 underline bar 6px below the label (column gap 6, padding 4 / 0).
- Text link (on light): Inter 14/400 #3F7256 ("Questions? Chat on WhatsApp"), Inter 16/600 #3F7256 for panel actions ("View all", "Calendar").
- Footer link: Inter 14/400 #FFFFFF.
- Hover/visited/underline-on-hover: not designed.

### 2.16 Breadcrumb
Plain text, Inter 12/400 lh 1.4, #8A8F89, separator " / " (e.g. "Home / Menu / Cart"). Sits at the top of the page header (cream band). Current-page styling or link colour: not designed.

### 2.17 Avatar
32x32 circle, bg #E4EEE8, no initials or image (admin top bar only). Other sizes: not designed.

### 2.18 Image placeholder
bg #E4EEE8, centred column (gap 8, padding 16): image icon 32 (stroke #3F7256) + caption Inter 12/400 #3F7256 ("[Food photo]"). Atom size 320x200.

> **Phase 9.5 Step 3:** this tile stays for dish and category cards. Large images that the restaurant has not supplied yet (home hero, promo cards, About, Visit Us, Party Hall, the Contact map) use `BrandPlaceholder` instead: the gold "G" monogram on deep green (#173A2A), green 700 (#2B5A42, on deep-green sections) or cream (#F6F1E9), with a faint diagonal line texture and an honest caption ("Signature dish photo coming soon", "Map coming soon"). It never imitates food photography.

### 2.19 Logo
Horizontal logo 98x56 (radius 8) in nav bars, sidebar and drawers; vertical logo 72x120 in the footer. Supplied as PNG (gold mark).

---

## 3. Molecules

### 3.1 Section heading
Centred column, gap 8. Title row: gold rule 40x3 #FBD034, gap 20, title, rule.
| | Desktop / tablet | Mobile |
|---|---|---|
| Title | Playfair 36/700 lh 1.2 #292D29 | Playfair 28/700 |
| Subtitle | Inter 16/400 lh 1.55 #555A55 | same |

### 3.2 Food card (grid / vertical)
| Part | Spec |
|---|---|
| Card | bg #FFFFFF, border 1px #E5DFD4, radius 16, shadow.sm, column, overflow hidden |
| Width | 296 (Home desktop), 293.33 (Menu 3-column grid), 340 (tablet 2-up), 358 (mobile, full width) |
| Height | 338 with 2-line description; 317 with 1-line |
| Image | full width x 176 high (296x176 ≈ 5:3), bg #E4EEE8 placeholder, no own radius (clipped by card) |
| Favourite | 36 icon button, absolute top 11, right 13 (see 2.2) |
| Body | padding 16, gap 8, column |
| Title row | veg marker 16 + name Inter 22/600 lh 1.3 #292D29, gap 8 |
| Description | Inter 14/400 lh 1.5 #555A55 (2 lines at 296) |
| Footer | row, space-between, align center, gap 8, padding-top 8 |
| Price | Inter 20/700 lh 1.2 #292D29, "₹ [Price]" |
| CTA | Primary sm "Add to Cart" + shopping-cart icon 16 (h35, min-width 130) |

Unavailable state (Menu desktop item 6): image opacity 0.5 with caption "Currently unavailable"; description "Currently unavailable – availability is managed by the restaurant."; CTA disabled (bg #E5DFD4, text "Unavailable" #8A8F89, arrow icon #8A8F89, min-width 132). Price and title unchanged. Hover state: not designed.

> **Phase 9.5 Step 3:** unavailability is stated once (in the description); the photo caption stays "Food photo". When the card links to the dish ("View details") the link is an outline button while the dish is unavailable. Hover: shadow md (as the category card). After "Add to Cart" the button shows "Added" with a tick for about 1.5 s, next to the existing toast.

### 3.3 Food row (mobile list item)
Card bg #FFFFFF, border 1px #E5DFD4, radius 12, padding 12, gap 12, row, align center, h 113.
- Photo 84x84 #E4EEE8 placeholder (no radius set in export).
- Copy column gap 4: veg marker 16; name Inter 16/600 lh 1.2; description Inter 12/400 #8A8F89; price Inter 20/700.
- CTA: Outline green sm "Add" + arrow (min-width 83).
- Unavailable row: not designed.

### 3.4 Cart line item
Card bg #FFFFFF, border 1px #E5DFD4, radius 12, padding 16, gap 16, row, h 112 (molecule sheet: 640x112).
- Image 80x80 radius 8 #E4EEE8.
- Info column gap 4: marker + name (Inter 16/600), customisation Inter 12 #8A8F89, unit price "₹ [Unit price]" Inter 14 #555A55.
- Quantity stepper sm; line total Inter 20/700; remove (trash) icon 20 stroke #C0392B.

### 3.5 Category card
160x160, bg #FFFFFF, border 1px #E5DFD4, radius 16, shadow.sm, column centred, padding 8 / 8 / 16 / 8, gap 12. Image 144x104 radius 12 #E4EEE8 with caption "[Starters photo]". Title Inter 16/600 lh 1.2 #292D29. Labels: Starters, Main Course, Biryani, Chinese, Tandoor, Beverages, Desserts (illustrative). Hover/selected: not designed.

### 3.6 Service highlight
Row, align center, padding 8, gap 16. Icon wrap 52x52 circle #E4EEE8 (padding 12) with 28 icon stroke #3F7256. Copy column gap 4: title Inter 16/600 lh 1.2 #292D29; description Inter 14/400 lh 1.5 #555A55, width 200.
Items: Order Your Food ("Self pickup & drive-in pickup. Delivery coming soon."), Reserve a Table, Book Our Party Hall, Quality & Freshness (icons: bag, table, cake, cloche).

### 3.7 Info card row (Visit Us)
Row, gap 14. Icon wrap 42x42 circle #FEF5D2 (padding 10) with 22 icon stroke #3F7256. Copy gap 4: title Inter 16/600; value Inter 14/400 #555A55, width 200. Items: Location, Opening Hours, Contact Us.

### 3.8 Testimonial card
Desktop/tablet: 588w, bg #173A2A, radius 24, padding 32 / 40, gap 12.
- Title "What Our Guests Say" Playfair 28/600 #FFFFFF (mobile: Inter 22/600).
- Rating: 5 star outline icons 18 (mobile 16), stroke #FBD034, gap 4.
- Quote Inter 16/400 lh 1.55 #FFFFFF (mobile 14/1.5), width 508.
- Author "– [Guest name]" Inter 14 #FBD034 (not on mobile).
- "Sample placeholder" Accent badge.
Mobile: radius 16, padding 24 / 20, gap 10.

### 3.9 Visit Us card
588w, bg #FFFFFF, radius 24, shadow.md, padding 32, gap 24; title Playfair 28/600. Mobile: radius 16, padding 24 / 20, gap 16, title Inter 22/600.

### 3.10 Promo card (Book a Table / Party Hall)
Desktop/tablet: 588x260 (tablet: full width x 260), bg #173A2A, radius 24, row.
- Copy: width 320, padding 32 / 24 / 32 / 32, gap 12, justify center: overline (Inter 12/600 ls 2px uppercase #FBD034), title Playfair 36/700 #FFFFFF, description Inter 14 #FFFFFF (width 264), Primary sm CTA.
- Image: 268x260 (#E4EEE8 placeholder).
Mobile: column, radius 16, image 150 high on top, copy padding 20, gap 8, title Playfair 28/600, h 342.
Texts: "Reserve your spot / Book a Table" and "Celebrate with us / Party Hall Booking".

### 3.11 Pickup method card / selectable option card
Row, align center, padding 16, gap 14, radius 12, h 71 (sheet 360x71). Radio 20 + icon 24 + copy (title Inter 16/600, description Inter 12 #8A8F89, gap 2).

| State | Bg | Border | Title |
|---|---|---|---|
| Default | #FFFFFF | 1px #E5DFD4 | #292D29; icon #3F7256 |
| Selected | #E4EEE8 | 2px #3F7256 | #292D29; radio selected |
| Disabled ("Coming soon") | #F6F1E9 | 1px #E5DFD4 | #8A8F89; icon #8A8F89 |

Options: Self pickup ("At the counter"), Drive-in pickup ("Brought to your car"), Delivery ("Coming soon", disabled). Payment uses the same card: Pay online ("UPI, cards, net banking"), Pay at pickup ("Cash or UPI at the counter"). Three options sit in a row with gap 16 (equal widths).

### 3.12 Numbered step header (form sections)
Row, align center, gap 12. Number circle 28x28 #3F7256 with Inter 13/600 #FFFFFF. Copy gap 2: title Inter 22/600 lh 1.3; subtitle Inter 14/400 #555A55 (optional).
Form section card: bg #FFFFFF, border 1px #E5DFD4, radius 12, padding 24, gap 16. Sections stack with gap 24. Completed/active/locked step states: not designed.

### 3.13 Status timeline step (order tracking)
Row gap 16. Rail column (gap 4): marker 32 circle + connector 2x36. Copy padding-top 4, gap 2: title Inter 16/600 lh 1.2; meta Inter 12 #8A8F89.

| State | Marker | Connector | Title colour | Meta |
|---|---|---|---|---|
| Done | #3F7256, white check 16 | #3F7256 | #292D29 | [Time] |
| Current | #FBD034, clock 16 #292D29 | #E5DFD4 | #292D29 | [Time] |
| Pending | #F6F1E9, border 1.5px #8A8F89 | #E5DFD4 | #8A8F89 | "Pending" |
| Error (PDF only) | #C0392B, white x | #E5DFD4 | #C0392B | [Time] |

Steps: Order placed, Accepted by the kitchen, Preparing your food, Ready for pickup, Picked up.

### 3.14 Order summary rows / card
Row: space-between, gap 8, h 21. Label Inter 14/400 #555A55; value Inter 14/400 #292D29; discount value "– ₹ [Discount]" #2E7D4F. Divider 1px #E5DFD4. Total row: "Total payable" Inter 16/600, value Inter 28/700.
Card (checkout): width 400, bg #FFFFFF, border 1px #E5DFD4, radius 16, shadow.sm, padding 24, gap 14. Contains title (Inter 22/600 "Your order (3 items)"), coupon row (input + outline "Apply", gap 8), rows Subtotal / Taxes (GST) / Packaging charges / Coupon discount, divider, total, full-width primary CTA ("Place Order · ₹ [Total]" or "Proceed to Checkout"), note Inter 12 #8A8F89.
Booking/enquiry summary cards: width 384, radius 12, shadow.md, padding 24, gap 14; key/value rows with icon 20 #3F7256 + key 14 #555A55 + value 16/600 #292D29.

### 3.15 Package card (Party Hall)
Column, padding 24, gap 12, radius 12, h 264; three per row, gap 24 (≈384 each).
- Default: bg #FFFFFF, border 1px #E5DFD4; button Outline green sm "Select".
- Selected: bg #E4EEE8, border 2px #3F7256; button Primary sm "Selected".
- Name Inter 22/600; price "₹ [Price] / person" Inter 20/700 #3F7256; "Min. [n] guests" Inter 12 #8A8F89; inclusions Inter 14 #555A55.

### 3.16 KPI / stat card
bg #FFFFFF, border 1px #E5DFD4, radius 12, padding 20, gap 8, h 138. Head row gap 8: icon 18 stroke #3F7256 + label Inter 14/400 #555A55. Value Playfair 36/700 #292D29. Delta Inter 12 #8A8F89 ("[±%] vs yesterday"; positive/negative colouring not designed).
Cards: Today's orders, Revenue today (₹ [Amount]), Table bookings today, Open party enquiries.

### 3.17 Data table (admin panel)
Panel: bg #FFFFFF, border 1px #E5DFD4, radius 12, column.
- Panel head: padding 16 / 20, gap 12, title Inter 22/600, right action Inter 16/600 #3F7256.
- Header row: bg #F6F1E9, padding 12 / 20, gap 12, h 41, Inter 12/400 #8A8F89 (sentence case, not uppercase).
- Body row: padding 12 / 20, gap 12, h 49 (64 with toggles/markers), Inter 14/400 #292D29, 1px #E5DFD4 stroke (exported as a full border; reads as row dividers).
- Live-orders column widths: Order 90, Customer flex, Items 70, Pickup 110, Time 70, Status 100.
Row hover, selection, sorting, pagination: not designed.

### 3.18 Kanban order card (admin)
bg #FFFFFF, border 1px #E5DFD4, radius 8, padding 14, gap 10.
- Head: "#[Order ID]" Inter 16/600 + time Inter 12 #8A8F89.
- Optional arrival notice: bg #FDF1DC, radius 4, padding 8 / 10, gap 8, car icon 16 #A86A12, "Customer arrived · [Vehicle number]" Inter 12 #292D29.
- Items Inter 14 #555A55 ("[n]× [Item name]").
- Meta: pickup-type badge + total Inter 16/600 right-aligned.
- Actions (gap 8, equal width, sm): New → Reject (outline) + Accept (primary); Preparing → Mark ready; Ready → Handed over; Picked up → none.
Column: bg #F6F1E9, radius 12, padding 12, gap 12; header title Inter 22/600 + count badge.

> **Phase 9.5 Step 7 (kitchen density):** order number Inter 22/700 + status badge; time line Inter 14 `ink-soft` "Placed [time] · [n] min ago" (neutral; no urgency colours until thresholds are agreed); items Inter 18 `ink` with bold "[n]×" and a 1px divider between items; total right-aligned; actions md (48px) instead of sm; 4px left edge in the state colour (New warning, Preparing info, Ready success). Tablet: three active columns from 768px with Picked up below; mobile column chips 44px.

### 3.19 Toast / feedback overlay
380 wide x 50 (single line), radius 12, border 1px tone colour, bg tone bg, shadow.md, padding 14 / 16, gap 12, row align center. Icon 22 (tone colour), message Inter 14/400 #292D29, close (x) 16 stroke #555A55 at the end.

| Tone | Bg | Border/icon | Icon |
|---|---|---|---|
| Success | #E5F3EA | #2E7D4F | check-circle |
| Error | #FCEAE8 | #C0392B | x-circle |
| Info | #E7F0FA | #2563A8 | info |
| Warning | not designed | | |

Position, auto-dismiss timing and stacking: not designed. Messages are listed in section 4.10.

### 3.20 Search field
Input box h 48, bg #FFFFFF, border 1px #E5DFD4, radius 8, padding 12 / 16; placeholder Inter 16 #8A8F89. Menu desktop 360w ("Search dishes"), admin top bar 280w ("Search orders, bookings…"), mobile full width. The search fields have no leading search icon (only the nav search icon exists). Results dropdown: not designed.

### 3.21 Settings row (admin)
Row, border 1px #E5DFD4, padding 12 / 20, gap 12, h 63 (45 without hint). Copy gap 2: label Inter 16/600; hint Inter 12 #8A8F89. Trailing toggle or value.

### 3.22 Category side nav (Menu desktop)
Card width 240, bg #FFFFFF, border 1px #E5DFD4, radius 16, padding 16 / 12, gap 4. Heading "Categories" overline style (Inter 12/600 ls 2px uppercase #8A8F89). Item: radius 8, padding 10 / 12, Inter 16/400 lh 1.55. Active: bg #E4EEE8, text #3F7256. Inactive: no bg, text #292D29.

### 3.23 Pickup notice (mobile)
bg #E4EEE8, radius 8, padding 10 / 12, gap 8, bag icon 18, text Inter 12 #292D29 "Self Pickup & Drive-in Pickup. Delivery coming soon."

---

## 4. Organisms

### 4.1 Announcement bar
| | Desktop 1440 | Tablet 768 | Mobile 390 |
|---|---|---|---|
| Height | 41 | 33 | 33 |
| Bg | #173A2A | #173A2A | #173A2A |
| Padding | 10 / 120 | 8 / 32 | 8 / 16 |
| Layout | space-between | space-between | centred |
| Left | map-pin 16 (gold) + "Karimnagar, Telangana" Inter 14/400 #FFFFFF; gap 8; then clock 16 (gold) + "[Opening hours]"; item gap 20 | map-pin 14 + "Karimnagar, Telangana · [Opening hours]" Inter 12 #FFFFFF, gap 6 | map-pin 14 + "Karimnagar · [Opening hours]" Inter 12 #FFFFFF, gap 6 |
| Right | tag 16 + "[Special offer – to be announced]" Inter 13/600 ls 0.2px #FBD034 + arrow 16 (gold), gap 8 | "[Special offer]" Inter 12 #FBD034 | none |

Icons are stroke #FBD034. Dismiss button: not designed.

### 4.2 Navigation bar (desktop)
Height 88, bg #173A2A, padding 16 / 120, row space-between, align center, gap 24.
- Logo 98x56 (radius 8).
- Links: Home, Menu, Book a Table, Party Hall, About, Contact. Gap 32. Each item column (gap 6, padding 4 / 0): label Inter 16/400 lh 1.55 #FFFFFF; active label #FBD034 + indicator bar 24x2 #FBD034 centred under the label. Hover: not designed.
- Actions (gap 20): search icon 22 (stroke #FFFFFF); Login = user icon 20 + "Login" Inter 16/400 #FFFFFF (gap 8); cart = 40x40 hit area with cart icon 24 #FFFFFF and count badge.
- Cart count badge: absolute left 24 / top -2 of the 40 box, pill #FBD034, padding 1 / 6, min-width 20, h 19, text Inter 12/400 #292D29 ("0").
- Logged-in state, sticky/scrolled state: not designed.

### 4.3 Tablet header
Height 84, bg #173A2A, padding 14 / 32, gap 16. Logo 98x56; actions gap 20: search, login (user), cart, menu (hamburger), all icons 24 #FFFFFF (no text, no cart badge shown).

### 4.4 Mobile header (Home) and mobile app bar (inner pages)
- Home header: h 80, bg #173A2A, padding 12 / 16, gap 12, space-between. Logo 98x56; actions gap 16: cart 24 + menu 24 (white). No cart badge.
- App bar (Menu, Cart, Checkout, Book a Table…): h 57, bg #173A2A, padding 14 / 16, gap 12, row: back arrow 22 #FFFFFF, title Inter 22/600 lh 1.3 #FFFFFF (flex), optional trailing icon 22 (search on Menu).
  > **Phase 9.5 Step 3:** on Menu and category pages the trailing icon is the **cart** with its item count (the full header, and with it the cart, is hidden below 768px). Back and cart targets are 44px. The count badge is not shown at 0.

### 4.5 Mobile menu drawer (customer)
300 x 844, bg #173A2A, padding 20 / 20 / 24 / 20, column gap 4.
- Top row: logo 98x56 + close icon 24, space-between, padding-bottom 16 (h 72).
- Items (h 57): padding 14 / 8, gap 12, icon 20 stroke #FBD034, label Inter 18/400 lh 1.6 #FFFFFF. Order: Home (home), Menu (utensils), Book a Table (table), Party Hall (cake), About (info), Contact (phone).
- Spacer pushes the footer buttons down: "Login with OTP" (outline on dark lg, full width) then "Order Food" (primary lg, full width, margin-top 8).
- Active item style, scrim/backdrop, slide direction: not designed.

### 4.6 Bottom tab bar (customer mobile)
Not designed. Instead, mobile screens have a sticky bottom action bar:
- bg #FFFFFF, shadow.md, padding 12 / 16 / 20 / 16, gap 12, h 80.
- Left: caption Inter 12 #8A8F89 ("[n] items" / "Total") over value Inter 20/700 ("₹ [Total]").
- Right: full-flex primary lg CTA ("View Cart" on Menu; Item Detail uses stepper lg + CTA).

### 4.7 Footer
Desktop: bg #173A2A, padding 56 / 120 / 32, column gap 40, h 385.
- Columns row: space-between, gap 48.
  - Brand: width 280, gap 16: vertical logo 72x120, about text Inter 14/400 lh 1.5 #FFFFFF ("A premium dining destination in Karimnagar for great food, warm hospitality and memorable celebrations.").
  - Link columns (gap 12): heading Inter 16/600 lh 1.2 #FBD034; links Inter 14/400 lh 1.5 #FFFFFF.
    - Quick Links: Home, Menu, Book a Table, Party Hall
    - Company: About Us, Contact Us
    - Policies: Privacy Policy, Terms & Conditions, Refund & Cancellation
    - Stay Connected: 4 social buttons (Instagram, Facebook, YouTube, WhatsApp) each 34x34 circle, border 1px #FBD034, padding 8, icon 18 #FFFFFF, gap 12; note "[Social media links – to be supplied]" Inter 12 #FFFFFF.
- Divider 1px #2B5A42.
- Bottom bar: space-between, Inter 12/400 lh 1.4 #FFFFFF: "© 2026 Caffino Grand. All rights reserved." / "Karimnagar, Telangana, India".
Tablet: padding 40 / 32 / 24, columns wrap (column gap 40, row gap 32), h 512.
Mobile: padding 32 / 20 / 24, gap 20, h 469: logo, about ("A premium dining destination in Karimnagar."), two link columns (gap 32; headings Inter 13/600 ls 0.2 #FBD034; col 1 Quick Links: Menu, Book a Table, Party Hall; col 2 Company: About Us, Contact Us, Privacy Policy, Terms), social row (Instagram, Facebook, YouTube only), "© 2026 Caffino Grand · Karimnagar, Telangana".
Link hover: not designed.

### 4.8 WhatsApp floating button
| | Desktop | Tablet | Mobile |
|---|---|---|---|
| Form | pill with label | circle | circle |
| Size | h 52, min-width 192 | 56x56 | 56x56 |
| Content | whatsapp icon 24 #FFFFFF + "Chat on WhatsApp" Inter 13/600 ls 0.2 #FFFFFF, gap 10 | icon 28 | icon 28 |
| Padding | 14 / 20 / 14 / 16 | centred | centred |
| Bg / radius / shadow | #2E7D4F / 999 / shadow.lg | same | same |
| Position in frame | x 1216 (32 from right), y 900 | x 688 (24 from right), y 900 | x 318 (16 from right), y 760 |

Treat as fixed bottom-right; exact bottom offset is not defined (frames are full-page).

### 4.9 Hero (Home)
| | Desktop | Tablet | Mobile |
|---|---|---|---|
| Section | bg #173A2A, padding 72 / 120 / 96, row space-between, gap 64, h 588 | padding 48 / 32 / 72, column gap 20, h 764 | padding 32 / 20, column gap 16, h 745 |
| Copy | width 560, gap 24 | | |
| Overline | Inter 12/600 ls 2px uppercase #FBD034 | same | same |
| Headline | Playfair 56/700 lh 1.1 ls -0.5 #FFFFFF | Playfair 44/700 lh 1.15 ls -0.25, width 600 | Playfair 36/700 lh 1.2 |
| Supporting | Inter 18/400 lh 1.6, width 520 | Inter 18/1.6, width 600 | Inter 16/1.55 |
| CTAs | row gap 16, padding-top 8: Order Food (primary lg), Book a Table, Book Party Hall (outline on dark lg) | row gap 12 | stacked full-width, gap 16 |
| Image | 600x420, radius 24 | full x 340, radius 24 | full x 220, radius 16 |

Service strip below the hero overlaps it: margin-top -48 desktop (strip 1200w, white, radius 16, shadow.md, padding 24 / 32, 4 items space-between, gap 24), -40 tablet (2x2 grid, column gap 16, row gap 8, padding 16), -16 mobile (stacked, gap 8, padding 16).

### 4.10 Feedback overlays (all designed messages)
Customer: Coupon applied (success), Arrival notified (success), Added to calendar (success), Message sent (success), Opens WhatsApp / Opens maps / Opens phone (info).
Admin: Order accepted, Marked ready, Order handed over, Booking approved, Booking saved, Booking completed, Guest seated, Enquiry confirmed, Quotation sent, Item saved (success); Order rejected (error); Orders paused, Booking declined, Calling customer, WhatsApp customer (info).
Exact copy is in the HTML (e.g. "Order rejected – customer notified. Online payments are refunded automatically.", "New orders paused – customers see “Not accepting orders right now”.").

### 4.11 Modal / confirm dialog
Not designed (no modal, dialog or scrim layer in any file). Destructive confirmations (reject order, decline booking) only have result toasts.

> **Built (Phase 4, refined Phase 9.5 Step 2), not from a design:** native `<dialog>`, white, radius 16, 480 wide, scrim ink 45%; title, description (wired as the accessible description), 40px close button; footer buttons stack on mobile. Esc / backdrop close unless something is in progress; focus returns to the opener; the page scroll lock is shared, so a modal over a drawer keeps the page locked. ConfirmDialog ignores a repeated Confirm click within 800 ms.

### 4.12 Admin sidebar
Width 248, full height, bg #173A2A, padding 24 / 16, column gap 4.
- Logo 98x56.
- Role overline "ADMIN" (Inter 12/600 ls 2px uppercase #FBD034).
- Spacer 16.
- Nav items (h 40): radius 8, padding 10 / 12, gap 12, icon 20, label Inter 16/600 lh 1.2.
  - Inactive: no bg, label and icon #FFFFFF.
  - Active: bg #FBD034, label and icon #292D29.
  - Order and icons: Overview (dashboard), Orders (receipt), Table bookings (calendar), Party hall (hall), Menu (utensils), Customers (users), Reports (chart), Settings (settings).
- Section labels (other than "ADMIN"), collapse, hover, count badges: not designed.

> **Phase 9.5 Step 2:** the sidebar stays mounted across sections (persistent admin layout). Payments (card icon) sits after Party hall (Phase 9). Hover: white 10%; pressed: white 15%. Menu, Customers, Reports and Settings open admin "Coming soon" pages until those modules exist.

> **Phase 10:** those four modules exist now and open their own screens (designs: Admin – Menu, Customers, Reports, Settings).

### 4.13 Admin top bar
h 84, bg #FFFFFF, 1px #E5DFD4 stroke (bottom divider), padding 16 / 32, row, align center, gap 16.
1. Title block (flex): page title Playfair 28/600 lh 1.25 #292D29; meta Inter 12 #8A8F89 (e.g. "Today, [Date]", "[n] active · Pickup only").
2. Search field 280x48 "Search orders, bookings…".
3. Store status: Success badge "Accepting orders" (a badge, not a toggle, on desktop). Paused badge state: not designed.
4. Bell icon 22 stroke #555A55 (unread dot: not designed).
5. User: avatar 32 #E4EEE8 + "[Admin name]" Inter 16/600, gap 8. Dropdown: not designed.

> **Phase 9.5 Step 2 (approved typography):** the page title is **Inter 28/600** (admin headings use Inter; see DESIGN-FOUNDATION.md), meta text uses `muted` #676C66. The **bell is not shown** until notifications exist (a control that does nothing is not offered). The search field is not shown (search is a future feature).

> **Phase 10:** the **bell is shown** (icon 22 in a 44px round target, ghost hover) with the unread count in the gold count badge (2.x). It opens the staff member's notifications in the standard side sheet (4.15, 420 wide): unread rows have a green dot, a soft-green surface and a SemiBold title; "Mark all as read" (ghost) and "View all notifications" (outline). The panel itself was not designed; it reuses existing components.

### 4.14 Admin mobile
- App bar: h 57, bg #173A2A, padding 14 / 16, gap 12: menu icon 24, title Inter 22/600 #FFFFFF ("Orders"), bell 22.
- Status tabs: chips row, bg #FFFDF8, padding 12 / 16 / 0, gap 8: "New ([n])" (selected), "Preparing", "Ready".
- Body: padding 16 / 16 / 24, gap 12, kanban order cards stacked.
- Bottom store bar: bg #FFFFFF, shadow.md, padding 12 / 16 / 20, gap 10, h 52: "Accepting orders" Inter 16/600 + toggle (on).
- Admin mobile menu drawer: 300 x 844, bg #173A2A, padding 24 / 16, gap 8; top row logo + close 22; "ADMIN" overline; items (h 44, padding 12, radius 8, gap 12, icon 20, Inter 16/600 #FFFFFF): Orders, Table bookings; note Inter 12 #FFFFFF "Menu, party hall, reports and settings are on the desktop dashboard." Active item: not designed.

> **Phase 9.5 Step 2:** the drawer lists **every section the staff member may open** (the same permission-filtered list as the sidebar), so the "on the desktop dashboard" note is removed; Party hall and Payments are fully responsive. Active item = sidebar style (gold, charcoal text). The bottom of the drawer shows the signed-in name and role and a "Log out" button (outline-light) with the usual confirmation. The bell is not shown on the app bar either.

> **Phase 10:** the bell is on the app bar (white icon, as designed) with the same panel as the desktop.

### 4.15 Admin side drawer
480 wide, bg #FFFFFF, shadow.md, padding 24, column gap 16.
- Header: title Playfair 28/600 (flex) + close icon 22, gap 12, h 35.
- Body: form fields (2.5), photo upload placeholder (h 160 #E4EEE8, "[Upload dish photo]"), Veg/Non-veg radio row (label 13/600, gap 20), settings row with toggle ("Available now").
- Footer actions: row gap 12, padding-top 8: "Cancel" (outline green lg) + "Save item" (primary lg), equal widths.
Drawers: "Add menu item" (h 887) — fields Item name, Category (select), Price (₹), Description; "New booking (walk-in / phone)" (h 815) — Guest name, Mobile number, Date, Time slot, Guests. Scrim and slide-in side: not designed.

### 4.16 Page header (customer inner pages)
bg #F6F1E9, padding 40 / 120, gap 8, h 189: breadcrumb, title H1 (Playfair 44/700 ls -0.25), subtitle Inter 16 #555A55.

---

## 5. Screens

### 5.1 Home – Desktop (1440 x 2977, bg #FFFDF8)
| # | Section | Height | Padding (t/r/b/l) | Bg | Layout |
|---|---|---|---|---|---|
| 1 | Announcement bar | 41 | 10/120/10/120 | #173A2A | space-between |
| 2 | Nav bar | 88 | 16/120 | #173A2A | |
| 3 | Hero | 588 | 72/120/96/120 | #173A2A | copy 560 + image 600x420, gap 64 |
| 4 | Service strip | 130 (margin-top -48) | 0/120 | – | 1 card 1200w |
| 5 | Explore Our Menu | 397 | 64/120 | #FFFDF8 | heading + 7 category cards (160 each, gap 16, justify space-between) |
| 6 | Promos | 324 | 0/120/64/120 | #FFFDF8 | 2 promo cards 588 x 260, gap 24 |
| 7 | Our Special Picks | 575 | 64/120 | #F6F1E9 | heading + 4 food cards 296w, gap 24 |
| 8 | Testimonial + Visit Us | 497 | 64/120 | #FFFDF8 | 2 cards 588w, gap 24 |
| 9 | Footer | 385 | 56/120/32/120 | #173A2A | |
| – | WhatsApp pill | 52 | fixed | #2E7D4F | bottom-right |

Section internal gap: heading to content 32. Container 1200.
Overflow note: 7 category cards (7x160 + 6x16 = 1216) and 4 picks (4x296 + 3x24 = 1256) are wider than the 1200 container; the PDF export shows the last card clipped. Plan for a carousel/scroll or narrower cards (4 picks fit at 282w).

### 5.2 Home – Tablet (768 x 3762)
| # | Section | Height | Padding | Notes |
|---|---|---|---|---|
| 1 | Announcement | 33 | 8/32 | |
| 2 | Header | 84 | 14/32 | 4 icons |
| 3 | Hero | 764 | 48/32/72/32 | stacked, image 704x340 |
| 4 | Services | 204 (margin-top -40) | 0/32 | 2x2 grid, column gap 16, row gap 8 |
| 5 | Explore Our Menu | 349 | 48/0/40/32 | category cards in a horizontal row (overflow scroll, gap 16) |
| 6 | Promos | 592 | 0/32/48/32 | 2 promo cards stacked, full width x 260, gap 24 |
| 7 | Special Picks | 514 | 48/32 | 2 food cards 340w, gap 24 |
| 8 | Testimonial + Visit Us | 750 | 48/32 | stacked, gap 24 |
| 9 | Footer | 512 | 40/32/24/32 | wrapping columns |
| – | WhatsApp FAB | 56 circle | 24 from right | |

### 5.3 Home – Mobile (390 x 4130)
| # | Section | Height | Padding | Notes |
|---|---|---|---|---|
| 1 | Announcement | 33 | 8/16 | centred single line |
| 2 | Header | 80 | 12/16 | logo + cart + menu |
| 3 | Hero | 745 | 32/20 | stacked, full-width CTAs, image h 220 r16 |
| 4 | Services | 356 (margin-top -16) | 0/16 | 1 card, 4 stacked items |
| 5 | Explore Our Menu | 340 | 32/0/24/16 | horizontal scroll, gap 12, hint "Swipe to see more →" Inter 12 #8A8F89 |
| 6 | Promos | 732 | 8/16/24/16 | 2 stacked mobile promo cards (342 each), gap 16 |
| 7 | Special Picks | 861 | 32/16 | 2 food cards full width (358), gap 16, then "View Full Menu" outline green lg |
| 8 | Testimonial + Visit Us | 530 | 32/16 | gap 16 |
| 9 | Footer | 469 | 32/20/24/20 | |
| – | WhatsApp FAB | 56 circle | 16 from right | |

No bottom tab bar on Home mobile.

### 5.4 Menu – Desktop (for the food grid)
Page header 189 → toolbar (h 80, padding 24/120/8/120, gap 12: search 360, chips, spacer, sort 220) → content row (padding 24/120/64/120, gap 32): category nav 240 + results column (gap 20: category title Playfair 28/600, grid 3 columns `1fr 1fr 1fr`, gap 24 → 293.33 cards).
Menu – Mobile: app bar 57, body padding 16 (gap 16): search, chip row (horizontal scroll), pickup notice, category heading, food rows (gap 16), sticky bottom bar 80.

### 5.5 Admin – Overview (1440 x 900)
- Row: sidebar 248 | main (flex, column).
- Main: top bar 84 → content (padding 24 / 32, gap 24, bg #FFFDF8).
  - KPI row: 4 cards, gap 16, equal flex (≈270 each), h 138.
  - Panels row (gap 16, h 383): "Live orders" table panel (flex, h 347) | side column 380 wide (gap 16): "Today's bookings" panel (h 208, action "Calendar") + "Party hall enquiries" panel (h 159, action "View all").

### 5.6 Admin – Orders (1440 x 900)
- Same shell (sidebar active: Orders; top bar title "Orders", meta "[n] active · Pickup only").
- Content (padding 24 / 32, gap 24):
  - Filter row h 35, gap 8: chips All ([n]) / Self pickup / Drive-in / Scheduled, spacer, "Pause new orders" (outline green sm).
  - Kanban: 4 columns, gap 16, equal flex (≈270 each): New, Preparing, Ready for pickup, Picked up. Column heights follow content (437 / 437 / 288 / 200).

### 5.7 Admin Orders – Mobile (390 x 758)
App bar 57 → tabs 45 → body (cards) → bottom store bar 52.

---

## Not designed (summary)
Modal/confirm dialog and scrims; bottom tab bar (customer and admin); textarea; select dropdown/open list; button pressed/focus/loading states; hover states for links, nav, cards, chips, icon buttons; disabled checkbox/radio/toggle; warning toast; toast position/timing; logged-in nav state; cart badge on tablet/mobile; active item in mobile drawers; notification badge on bell; user menu dropdown; "Not accepting orders" badge in the admin top bar; table sorting/pagination; filled favourite heart; breakpoint tokens and container max-width tokens; empty states except where shown on screens not covered here.

## Discrepancies with "Known so far"
None in colour, type families, spacing or radius tokens; all verified. Notes to carry into code:
1. Shadows: sm `0 1px 3px rgba(41,45,41,.08)`, md `0 4px 16px rgba(41,45,41,.10)`, lg `0 12px 32px rgba(41,45,41,.14)`.
2. "Preparing" badge: Warning on customer tracking, Info in admin.
3. Time-slot legend uses "Full" + #FDF1DC while the slot uses "Booked" (cream) and "Needs approval" #FEF5D2 + gold border.
4. Desktop Home picks (4x296) and categories (7x160) overflow the 1200 container.
5. Table row and admin top bar borders are exported as full 1px strokes; they act as dividers.
6. WhatsApp button colour is status success #2E7D4F.
