# Admin menu drawer: double scrollbar and blank area — fix

Date: 2026-11-18. Scope: the shared side drawer and the Add / Edit menu item form. No API, schema, field or
validation change. (The screenshot attached to the request did not arrive; the fault was reproduced in the browser.)

## Root cause

Measured before the fix, at 1366×768 with a long form: the drawer **element itself** was 1,541px tall inside a
768px window and could be scrolled by 773px. Scrolling it carried the header and the footer off screen and showed
blank white space, and it sat beside the body's own scrollbar: two scrollbars.

1. A `<dialog>` scrolls by default (`overflow: auto`), and the drawer never switched that off.
2. The scrolling body was not a positioned container. Anything absolutely positioned inside it (visually hidden
   labels, the native `<select>` kept under the custom dropdown) was therefore laid out against the drawer, at its
   place in the long form, far below the screen. That made the drawer's own content taller than the screen.
3. The body let a scroll that reached its end carry on to whatever was behind it (`overscroll-behavior: auto`).

A second fault was hidden by the first: the portion and add-on cards were wider than the drawer (the Price field
and the remove button ran off the right edge). A `<fieldset>` is as wide as its content by default, and the
`1.5fr 1fr` columns could not shrink below their inputs. It only showed as a sideways scroll before.

## Fix

`apps/web/src/components/ui/Modal.tsx` (shared `Drawer`, so every admin drawer gets it):
- drawer: `box-sizing: border-box`, `height: 100dvh`, `overflow: hidden`; a column that cannot scroll;
- header and footer: `flex-shrink: 0`;
- body: the only scroller: `position: relative`, `flex: 1`, `min-height: 0`, `overflow-y: auto`,
  `overflow-x: hidden`, `overscroll-behavior-y: contain`;
- footer: a hairline and a soft upward shadow; Cancel on the left, Save item on the right, as before.

`apps/web/src/app/admin/menu/ItemDrawer.tsx`: `min-width: 0` on the fieldset and option cards, and
`minmax(0, …)` grid columns, so the cards fit the drawer.

Unchanged: the page scroll lock (already in place and counted across stacked dialogs), focus moving into the
drawer, Tab staying inside it, Escape closing it, focus returning to the button that opened it.

## Tests

`apps/web/e2e/admin-drawer-check.mjs` (demo database only; opens Add and Edit, fills a long description, adds
five portions and five add-ons, and closes **without saving**):

| Size | Result |
|---|---|
| 1366×768, 1920×1080, 1280×720 | pass |
| 1093×614 (1366×768 at 125% zoom), 1708×960 (at 80% zoom) | pass |
| 375×700 (phone) | pass |

For both Add and Edit at every size: exactly one scrolling element (the body); the drawer's own scroll position
stays 0 even when set directly; header at the top and footer at the bottom before and after scrolling to the end;
no gap between body and footer and no blank space under the content; the page behind does not move when the wheel
is turned at either end of the body; nothing is cut off sideways; Cancel is left of Save item and both are visible;
Tab stays inside, Escape closes, focus returns to "Add item", and the page lock is released.

Before the fix the same check reported, at every size: two scrolling elements (drawer and body), header moved by
up to 821px, footer not at the bottom, and scroll chaining not contained.

Also: TypeScript and ESLint clean; unit tests for the shared UI, admin menu, bookings, party hall and admin shell pass.

Not done: the production build was not re-run (it needs the dev server stopped). Zoom was tested as the
equivalent window sizes, not with the browser's zoom control. The other drawers that share this component
(orders, payments, bookings, hall setup, customers, notifications, the mobile menu) were not each opened in a
browser; they are covered by their unit tests.

Screenshots: `docs/design/screenshots/admin-menu-drawer/` (`before-…` shows the blank area, `after-…` the fix).