# Admin Settings: layout, navigation and save experience — report

Date: 2026-11-17. Page: `/admin/settings`. Scope: presentation only. No API, validation, permission or database
change; every existing setting, message and rule is kept. Verified on the demo database
(`caffino_grand_demo`) with `apps/web/e2e/admin-settings-check.mjs`.

The reference screenshot attached to the request did not reach me, so the "before" state is taken from the page
as it was and from the Phase 10 screenshots (see §6).

## 1. What was wrong, and the cause

| Problem | Cause | Fix |
|---|---|---|
| Content sat in the left 896px, with a large blank area to its right | The section wrapper was capped with `max-w-4xl` inside a 1600px admin content area | Cap removed; each section lays itself out across the available width (see §2) |
| Sections were one long narrow column | Every section was a single stacked card | Two cards side by side, or two / three field columns, from 1280px; one column below |
| Generic chips as navigation | Reused the filter `Chip` | A dedicated rail of pills (§2) |
| Save was easy to lose on long forms; "unsaved" was a line of grey text | Footer scrolled away with the card | Footer stays in view from 768px; a coloured indicator; a dot on the section pill |
| At 320px three sections scrolled sideways (found by the check) | Single-column grids could not shrink below their content, and a one-line status badge held a long sentence | Grids use `minmax(0, 1fr)`; the status is a wrapping line with a dot |

## 2. UI improvements

**Layout.** The settings area now uses the full admin content width at every size (measured: 100% in all eight
sections at all eight widths). No fixed widths were added. The sidebar and header are the existing admin shell,
unchanged.

**Navigation.** One white, rounded rail of pills: equal height (44px on touch widths, 40px on desktop), labels
never wrap, the selected section is green with white text, and the colour change eases over 200ms. When the rail
is wider than the screen it scrolls sideways and brings the selected pill into view. The section with unsaved
changes shows a gold dot. It remains a labelled group of real buttons (`aria-pressed`), reachable with Tab and
operated with Enter or Space.

**Cards.** One `SectionCard` for every section: white, 16px radius, soft shadow, heading and description, body,
actions footer; 20 / 24px padding. Fields are grouped under small headings.

| Section | Desktop layout |
|---|---|
| Business profile | Field groups "Restaurant", "Contact", "Address", "Map location" in three columns; time zone and currency as tiles |
| Hours | Restaurant hours and online ordering hours side by side; the note about booking / hall hours spans below |
| Ordering | Switches on the left (the "Accept online orders" box turns green while on), "Timing and limits" fields on the right |
| Payments and GST | Payments card (3/5) beside GST and charges (2/5) |
| Table booking, Party hall | Readiness status, then the configured values as tiles (three or four per row) |
| Notifications | Your notifications beside Delivery channels; each topic and channel is its own row |
| Policies | The three policies side by side |

**Payments.** Three method cards: Pay online and Pay at pickup each hold their switch and an "Enabled" /
"Disabled" badge and turn soft green while enabled; Cash on delivery is a dashed, muted card marked
"Unavailable" with the reason, and has no switch. The provider panel shows the provider, whether online payment
is available at checkout and whether live payments are approved. There is still no field for keys or secrets.

**Motion.** Section cards rise in over 220ms when the section changes (the second card 50ms later); switches,
pills, the method cards and the unsaved indicator ease their colour; buttons keep the existing hover and press
feedback. CSS only (Framer Motion is not installed). All of it is switched off by the project's reduced-motion
rule, and none exceeds the admin's 250ms interaction limit.

**Loading.** The skeleton now has the page's footprint: the rail of pills and a card with field rows.

**Save experience.** Save is disabled until something changes; an indicator reads "No unsaved changes." (green
dot) or "You have unsaved changes." (amber); Save shows a spinner while saving; a toast confirms; server and
field errors appear in the form as before. Leaving a section, or the page, with unsaved changes still asks
first. Discard is the quieter of the two buttons and sits beside Save.

## 3. Functionality preserved

Unchanged: the eight sections and every field in them; explicit Save per card; client and server validation and
their messages; the version check ("changed by someone else"); read-only view for Managers; the booking and hall
setup drawers; notification preferences per staff member; channel status; "Not set" for unset values; no
defaults or invented values. `settings-board.test.tsx` (15 tests covering all of this) passes without changes.

Not added, because they do not exist in the product and the brief says not to introduce fake settings: restaurant
description and branding, special holiday hours, booking policies as editable text, email / SMS notification
switches (no provider is configured), and per-event customer notifications.

## 4. Test results

| Check | Result |
|---|---|
| Settings tests (`settings-board.test.tsx`) | 15 pass, unchanged |
| Full frontend unit suite | 369 tests in 38 files pass |
| TypeScript, ESLint | clean |
| Browser check on the demo admin | 18 checks, 0 problems |
| Backend tests | not run: no API or backend file changed |
| Production build | not re-run (needs the dev server stopped) |

Browser check (signed in as the Owner):
- all eight sections at all eight widths: no sideways scroll, nothing outside the page, no wrapped pill, pills one
  height, no control sticking out, 100% of the content width used;
- untouched form: Save disabled, "No unsaved changes.";
- after typing: Save enabled, "You have unsaved changes.", dot on the pill;
- switching section while unsaved asks; "Keep editing" keeps the text;
- Discard restores the value and disables Save;
- a real save shows "Business profile saved." and returns to clean;
- a payment switch flips and its card changes state; Discard puts it back;
- keyboard: Tab moves along the rail, Enter opens the section, focus ring visible;
- accessibility scan (WCAG A/AA): eight sections at 1440px and two at 375px, no violations.

What the check changed in the demo database: it saved the profile's "Legal name" as a test value, then restored
it to empty and confirmed that after a reload. No switch was saved. It refuses to run against any database whose
name does not end in `_demo`.

Not verified: the Manager (read-only) view in a browser (covered by the unit test); the hours editor with many
windows; a physical phone.

## 5. Responsive verification

| Width | Layout | Result |
|---|---|---|
| 320, 375, 425 | One column; rail scrolls sideways; save bar at the end of each card, actions wrap at 320 | pass |
| 768 | One column; two-column field groups; sticky save bar | pass |
| 1024 | Sidebar visible; two-column groups; Ordering in two columns | pass |
| 1366, 1440 | Paired cards, three-column profile | pass |
| 1920 | Same, wider; content stops at the admin's 1600px limit and is centred | pass |

## 6. Screenshots

After: `docs/design/screenshots/admin-settings/` — every section at 1440 and 375px, Payments at 768, 1024, 1366
and 1920, the profile at 320 and 1920, and `1440-unsaved-changes.png`, `1440-saved.png`.

Before (from Phase 10, same sections at 1440px): `docs/design/screenshots/phase-10-admin-completion/`
`14-settings-profile-1440.png` to `21-settings-policies-1440.png`.

## 7. Files

Changed: `apps/web/src/app/admin/settings/SettingsBoard.tsx`, `SettingsSections.tsx`,
`NotificationPreferences.tsx`; `apps/web/src/app/globals.css` (rail scrollbar and card entrance).
New: `apps/web/e2e/admin-settings-check.mjs`, this report.
