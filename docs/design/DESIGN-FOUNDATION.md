# Caffino Grand — design foundation (Phase 9.5 Step 1)

This page records the foundation decisions that were approved and applied in Phase 9.5 Step 1. The tokens
themselves are defined in `apps/web/src/app/globals.css`, and the full token table is in
[../FRONTEND.md](../FRONTEND.md). Measured component values remain in [COMPONENT-SPECS.md](COMPONENT-SPECS.md).
The planning audit is [../PREMIUM-UI-UX-AUDIT.md](../PREMIUM-UI-UX-AUDIT.md).

## 1. Brand values (unchanged)

These values were not changed:
- Forest Green `#3F7256` (`brand-green`).
- Deep green `#173A2A`.
- Green 700 `#2B5A42`.
- Green soft `#E4EEE8`.
- Golden Yellow `#FBD034` and gold hover `#E6B91A`.
- Gold soft `#FEF5D2`.
- Warm White `#FFFDF8`.
- Light Cream `#F6F1E9`.
- Line `#E5DFD4`.
- Deep Charcoal `#292D29` and ink-soft `#555A55`.
- Veg `#1E8E3E` and non-veg `#B3261E`.
- Status fills (`success` `#2E7D4F`, `warning` `#A86A12`, `error` `#C0392B`, `info` `#2563A8`) and their `-bg` tints.

The following are also unchanged:
- The Playfair Display + Inter pairing.
- The radius, shadow and z-index scales.
- Heading sizes.

## 2. Text colours

Contrast ratios below are WCAG 2.x, computed from the token hex values.

| Token | Value | Use | White | Warm white | Cream |
|---|---|---|---|---|---|
| `ink` | `#292D29` | Primary text | 13.98 | 13.76 | 12.44 |
| `ink-soft` | `#555A55` | Body/secondary copy | 7.05 | 6.93 | 6.27 |
| **`muted`** (new) | `#676C66` | Captions, hints, meta, placeholders, table headers, breadcrumbs | **5.37** | **5.28** | **4.77** |
| `grey` | `#8A8F89` | **Decorative only:** borders, icons, disabled controls, strike-through decoration | 3.30 | 3.24 | 2.93 |
| **`brand-gold-deep`** (new) | `#9A6A00` | Gold accent text on a light surface, e.g. "Admin" in the staff sign-in heading | **4.73** | 4.66 | 4.21 |

`muted` is also 4.52:1 on green-soft and 4.91:1 on gold-soft. `brand-gold-deep` is 4.33:1 on gold-soft.

`brand-gold` is a fill for dark surfaces (1.48:1 on white), so gold **text** on a light surface uses
`brand-gold-deep` — the same hue, dark enough to pass AA at any size.

**Rule.** Never use `text-grey` for text that must be read. `grey` stays where it is decorative or on a disabled
control (WCAG exempts inactive controls).

### Status text

The status fill colours stay as they are for icons, borders, progress bars and the WhatsApp button. Readable text
in a status tone uses the new `-ink` tokens.

| Token | Value | On its `-bg` | On white | Before (fill colour used as text) |
|---|---|---|---|---|
| `warning-ink` | `#8F5E0F` | 4.98 | 5.56 | `#A86A12`: 3.97 on bg / 4.43 on white |
| `success-ink` | `#287047` | 5.24 | 6.00 | `#2E7D4F`: 4.41 on bg / 5.05 on white |

Success (green), warning (amber-brown) and error (red) remain three clearly different hues. Badges also carry a
text label, so colour is never the only signal.

Status icons keep the fill colours. Against their adjacent background they are above the 3:1 non-text minimum:
- warning `#A86A12`: 3.97 on warning-bg, 4.43 on white;
- success `#2E7D4F`: 4.41 on success-bg.

## 3. Keyboard focus

One global rule in `globals.css` draws the focus ring for `a`, `button`, `input`, `select`, `textarea`, `summary`
and `[tabindex]`:
- a 2px solid outline;
- a 2px offset;
- shown on `:focus-visible` only, so mouse clicks don't show it.

It is unlayered on purpose, so component classes such as `focus-visible:outline-*` or `outline-none` cannot weaken
or remove it.

**The colour follows the surface.**
- **Light surfaces** (white, warm white, cream, soft tints, gold, status tints) use `--color-focus-ring`, deep green
  `#173A2A`. Contrast: 12.54 on white, 12.33 on warm white, 11.15 on cream, 10.56 on green-soft, 8.46 on gold.
- **Green surfaces** (`bg-brand-green-deep`, `bg-brand-green-700`, `bg-brand-green`) use
  `--color-focus-ring-on-dark`, gold `#FBD034`. Contrast: 8.46 on deep green, 5.36 on green 700, 3.78 on brand
  green.
- The colour comes from the nearest **container** with one of those background classes. A focusable element's own
  background is ignored, because the ring is drawn on the surface around it. For example, a green button on a white
  page gets the deep-green ring.

**Before Step 1.** The global rule always drew `brand-green` `#3F7256`, and because it is unlayered it also
overrode the component-level gold classes. Measured results:
- 5.60 on white and 4.98 on cream (pass);
- 2.24 on the deep-green header, footer, admin sidebar, mobile app bars and mobile menu drawer (**fail**).

The audit's figure of 1.48:1 for gold rings on light surfaces assumed those component classes took effect. They
did not; the actual failure was the green ring on dark surfaces.

**Known limits:**
- A container whose green background is only responsive (`md:bg-brand-green`) is not detected.
- Elements inside horizontally scrolling rows (`overflow-x-auto`) can have the top and bottom of the ring clipped
  when the row has no vertical padding. This is a per-screen fix, planned for the responsive and accessibility step
  (audit §J step 8).
- The component-level `focus-visible:outline-*` classes are now inert and will be removed when those components are
  refactored in Step 2.
- `FoodCard` keeps its supplementary `focus-within` card ring (green at 40%). The required indicator is the 2px ring
  on the focused link or button inside the card.

## 4. Input borders (pending designer sign-off)

The approved input border `#E5DFD4` (`line`) is 1.33:1 on white, below the 3:1 that WCAG 1.4.11 asks for component
boundaries. It is **kept unchanged** pending designer sign-off. Mitigations:
- every input has a visible label;
- the focused input gets a 2px brand-green border (5.60:1) plus the 2px focus ring;
- error state uses a red border and a text message.

Options for the designer:
- darken `line` for inputs only, for example to about `#8A8F89` (3.30:1);
- or add a stronger bottom border.

## 5. Typography conventions (approved)

| Context | Headings | Body, captions, labels, controls |
|---|---|---|
| Customer site | Playfair Display (`font-display`) for page and section headings | Inter (`font-sans`) |
| Admin | Inter (`font-sans`) | Inter |
| Money (everywhere) | — | Inter 700 with tabular figures: the `money` utility. Never Playfair, including the ₹ glyph |

- **Price format:** `₹200`, with no space between the sign and the value. This supersedes the "₹ [Price]" note in
  COMPONENT-SPECS §1.2. `formatInr` already produces this form.
- **Line heights now tokenised:**
  - `text-caption` 12/1.4;
  - `text-price` 20/1.2;
  - `text-price-lg` 28/1.2.

  These match COMPONENT-SPECS §1.2. Before Step 1, captions and prices inherited their parent's line height
  (usually 1.5), so captions are now about 1px shorter per line.
- **Applying the conventions screen by screen is deferred to later steps.** This includes the 26 admin and modal
  headings that currently use Playfair, and prices still set in `font-display` in cart, checkout, item detail and the
  order board. Step 1 sets the rule and the utility only.

## 6. Sizing tokens

| Token | Value | Tailwind | Used by |
|---|---|---|---|
| `--spacing-btn-sm` | 35px | `h-btn-sm` | Button `sm`, FoodCard skeleton |
| `--spacing-chip` | 33px | `h-chip` | `Chip`, menu category chips, account nav chips |
| `--spacing-appbar` | 57px | `h-appbar` | Customer and admin mobile app bars |

Values are identical to the previous arbitrary values, so nothing moves. Two other 33/57px values are deliberately
not tokenised, because they are different components:
- the announcement bar height;
- the mobile menu drawer item height.

## 7. Token cleanup

**Aliases.** `--color-gold-soft` and `--color-green-soft` were removed. All 15 uses moved to `bg-brand-gold-soft` and
`bg-brand-green-soft`.

**Hard-coded colours replaced by tokens:**

| Where | Before | After |
|---|---|---|
| Button `danger` hover | `hover:bg-[#A33024]` | `hover:bg-error-hover` (`#A33024`) |
| QuantitySelector hover | `hover:bg-[#d3e3da]` | `hover:bg-brand-green-soft-hover` (`#D3E3DA`) |
| WhatsApp button hover | `hover:bg-[#256a42]` | `hover:bg-success-hover` (`#256A42`) |
| DietMarker fill | `fill="#fff"` | `fill="var(--color-white)"` |

Hex values are still used where CSS variables cannot be: `app/layout.tsx` theme colour, `manifest.ts`,
`opengraph-image.tsx`, and the Razorpay Checkout theme in `lib/payments.ts`.
