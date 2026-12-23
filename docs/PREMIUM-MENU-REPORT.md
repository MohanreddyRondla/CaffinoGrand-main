# Premium restaurant website: rich menu, food photography and menu experience — report

> **Superseded on 2026-12-16.** The invented demo menu described here has been removed and replaced by the official menu:
> see [REAL-MENU-IMPLEMENTATION-REPORT.md](REAL-MENU-IMPLEMENTATION-REPORT.md).

Date: 2026-11-16.

## 1. Decisions taken with the owner before building

| Question | Decision |
|---|---|
| Where do 100+ invented dishes go? | A **separate demo database** (`caffino_grand_demo`). The business database is not touched. |
| How are photos sourced? | Unsplash, through an API key supplied by the owner. The key is passed at run time and is stored in no project file. |
| May new dish fields be added? | Yes: one additive migration. |
| Photo master size | 2560px masters; the website serves smaller optimised versions. |

## 2. What was delivered

### Phase 1 — richer dish data (works for the real menu too)
- Migration `V17__menu_item_presentation.sql`: five optional columns on dishes (full description, original "was" price,
  Bestseller flag, New flag, dietary information) and a check that a "was" price is higher than the price.
- Public menu API: `originalPrice`, `bestseller`, `newArrival`, `prepTimeMinutes` on every dish; `longDescription`
  and `dietaryInfo` on the dish page.
- Admin API and the admin dish form: all of the above, plus a **Photo** field for dishes and categories.

### Phase 2 — demo menu
- `scripts/demo/demo-menu.mjs`: **143 invented dishes in 14 categories**, with realistic INR prices, short and full
  descriptions, veg / non-veg / egg, preparation times, dietary notes, 39 bestsellers, 13 new dishes, 7 with a
  "was" price, 2 marked unavailable, and **343 portions and add-ons** (pizza sizes, extra cheese, half / full, and so on).
- `scripts/demo/seed-demo.mjs`: loads it. It **refuses any database whose name does not end in `_demo`** (verified
  against `caffino_grand`), is repeatable (a second run changes nothing), never deletes a dish, and writes only menu
  rows plus the "accepting orders" switch in the demo database.

### Phase 3 — food photography
- `scripts/demo/photos.mjs`: searches Unsplash, picks a photo per dish, downloads a 2560px master, writes a 1600px
  WebP for the site and records the credit.
- Result: **143 dish photos and 14 category photos** (157 files, 22.9 MB served from `apps/web/public/menu`; 94.6 MB
  of masters in `apps/web/media-originals`, which the website does not serve).
- Credits for every photo (photographer, photo page, licence): `apps/web/public/menu/credits.json`. 121 photographers.
- Delivery: Next.js resizes per screen and serves WebP / AVIF. Measured: a phone-width request for a dish photo
  returns a 24 KB WebP. Photos below the fold load lazily; image boxes have fixed dimensions, so nothing shifts.

### Phase 4 — customer experience
- **Cards:** Bestseller (gold) and New (green) text badges; struck-through earlier price; photo with hover zoom.
- **Menu page:** Bestsellers filter (alongside veg, non-veg, available now); category descriptions; the existing
  search, sort and category navigation.
- **Dish page:** full description, dietary information, badges, "was" price; the existing portions, add-ons,
  quantity, cooking instructions and Add to Cart.
- **Homepage:** hero photo of a featured dish; Popular categories with photos; Chef's Recommendations; Bestsellers;
  Today's Offers; New on the Menu; five themed collections (Pizza & Burgers, Indian Favourites, Coffee & Beverages,
  Desserts & Sweets, Combos & Family Meals) in three different layouts; then the existing booking cards, testimonial
  and location sections. Every food section is built from the published menu and appears only when the menu has
  dishes for it.

## 3. Data safety

| Check | Result |
|---|---|
| Business database `caffino_grand` after all of this | 1 dish, 1 category, 4 orders: unchanged. Still on schema version 16 (see §7). |
| Demo database `caffino_grand_demo` | 143 dishes, 14 categories, 343 options; **0 orders, 0 customers, 0 payments, 0 reviews** |
| Razorpay | Demo backend runs with `RAZORPAY_ENABLED=false` and `PAYMENT_JOBS_ENABLED=false`. No payment was made or simulated. |
| Reviews / testimonials | None invented. The testimonial section still shows only real published reviews (there are none, so it is absent). |
| Offers | "Today's Offers" lists dishes that carry a higher "was" price in the menu data. No coupon or discount code was created. |
| Unsplash key | Not present in any project file (searched). |

## 4. Test results

| Suite | Result |
|---|---|
| Backend, full (`mvnw test`) | 288 tests, 0 failures (1 new: presentation fields saved, published, kept, cleared, validated) |
| Frontend unit (Vitest) | 368 tests in 38 files, all pass (new: bestseller filter, badges, struck price, collections) |
| TypeScript, ESLint | clean |
| Production build | passes |
| End-to-end on the demo site (`e2e/premium-menu-check.mjs`) | 8 checks, 0 problems |

The end-to-end check, which refuses to run unless the API is on the demo database, confirmed:

- all 157 photo addresses return an image, and a phone gets a 24 KB WebP rather than the full file;
- at 390px and 1440px the menu shows all 143 dishes in 14 sections; the veg, non-veg, available and bestseller
  filters, two filters combined with a search, and three sort orders all match the data; 143 photos load, none broken;
- customising a dish: Margherita, Large + Extra cheese, × 2 shows ₹1,058; the cart lists the choices and the
  **server-priced** total is ₹1,058;
- home, menu, a category page and a dish page at 320, 375, 390, 430, 768, 1024, 1440 and 2560px: no sideways
  overflow, nothing left hidden, no broken photos, no console errors;
- accessibility scan (WCAG A/AA) of the homepage and menu at 390 and 1440px: no violations;
- reduced motion: nothing hidden or animating, photos shown immediately.

Problems this check found during the work, all fixed: a sideways scroll at 320px (price, "was" price and button no
longer fitted a narrow card; and the longer heading "Chef's Recommendations" did not fit between its rules);
carousel cards that stayed faded until scrolled sideways; a loading label without a role.

**Not tested**
- Admin changes appearing on the customer site were verified by the backend test (admin API → public API), not by
  clicking through the admin screens in a browser.
- Checkout and payment were not exercised (by design: no orders or payments in the demo).
- A true 3840px (4K) viewport was not run; 2560px was the largest.
- The dish-photo match was checked by eye on contact sheets, not exhaustively (see §6).

## 5. Admin capabilities

Already present and unchanged: view, create, edit, reorder and switch off categories (delete only when a category has
never held a dish); add, edit, archive and restore dishes; prices; availability; veg / non-veg; portions and add-ons.

Added: Bestseller and New toggles, original price, full description, dietary information, and a Photo field for dishes
and categories.

**Not possible yet: uploading a photo.** There is still no file storage. The Photo field takes the path of an image
already on the website (`/menu/…`) or an `https://` address; anything else is rejected on both the form and the
server. Proper uploads need a storage decision (object store or a protected media volume).

## 6. Honest notes on the photos

- They are **stock photos, not pictures of food cooked at Caffino Grand**. They should be replaced with the
  restaurant's own photography before going live.
- A photo shows the *kind* of dish. Many are a good match (paneer tikka, biryani, butter chicken, pizzas, coffees);
  some are only approximate. Known weak ones: Crispy Corn (corn on the cob, not a fried snack), Chole Bhature (a
  spread of dishes), Sweet Lassi and Buttermilk (generic yoghurt drinks), Dal Makhani (a yellow dal), and several
  burgers and combos that share a look. A first pass also produced some plainly wrong picks (a bird for Gobi 65, a
  café interior, a spirits bottle); those were replaced.
- **Unsplash terms.** The Unsplash licence allows downloading and using the photos. Their API guidelines, however,
  ask applications to display images from Unsplash's own addresses (hotlinking) and to report each download. Photos
  are stored locally here, as the brief asked; 31 of 143 downloads have been reported so far (the demo key allows 50
  requests an hour), and the rest can be reported by running `node scripts/demo/photos.mjs --track` again. If this
  demo were ever shown publicly, the terms should be re-read first.
- Two demo dish names include brand names (Oreo, KitKat), as is common on café menus. Worth reviewing for a real menu.

## 7. Outstanding items and things to know

1. **The site is currently running on the demo database.** To return to your own data, stop the backend and start
   it normally (`scripts/demo/README.md`).
2. **The business database has not been migrated yet.** The first normal start applies V17 (five optional columns;
   no existing row changes), as approved.
3. **Photo upload** in the admin is not built (§5).
4. **Quick view** (a pop-up from a card) was not built; a card opens the full dish page, which has every option.
5. **Spice level** as a separate choice was not added: the menu model has portions and add-ons only. Customers can
   state it in "Cooking instructions".
6. **Popularity indicator:** covered by the Bestseller flag; there is no separate popularity score.
7. **Hall and interior photos** remain branded placeholders on purpose: stock venue photos would misrepresent the
   real premises.
8. The demo dishes are orderable in the demo database (ordering is switched on there so the cart can be tried).
   Nothing was ordered.

## 8. Files

New:
- `apps/api/src/main/resources/db/migration/V17__menu_item_presentation.sql`
- `scripts/demo/demo-menu.mjs`, `seed-demo.mjs`, `photos.mjs`, `README.md`
- `apps/web/src/components/home/MenuCollections.tsx`, `collections.test.tsx`
- `apps/web/e2e/premium-menu-check.mjs`
- `apps/web/public/menu/**` (157 WebP files, `credits.json`), `apps/web/media-originals/menu/**` (masters)

Changed (backend): `menu/domain/MenuItem.java`, `menu/web/MenuDtos.java`, `menu/web/AdminMenuDtos.java`,
`menu/service/MenuQueryService.java`, `menu/service/MenuAdminService.java`; tests `MenuAdminApiTest.java`,
`MigrationTest.java` (version list).

Changed (frontend): `lib/types.ts`, `lib/admin-menu.ts`, `lib/menu.ts`, `app/admin/menu/ItemDrawer.tsx`,
`components/food/FoodCard.tsx`, `components/menu/MenuBrowser.tsx`, `ItemDetail.tsx`, `MenuPage.tsx`,
`components/home/HomeSections.tsx`, `components/layout/PageParts.tsx`, `app/page.tsx`; tests `menu.test.tsx`.

Docs: this report, `docs/FRONTEND.md`.

## 9. Screenshots

`docs/design/screenshots/premium-menu/`: `check-home-390.png`, `check-home-1440.png`, `check-home-2560.png`,
`check-menu-390.png`, `check-menu-1440.png`, `check-dish-customised-1440.png`, `check-cart-1440.png` (final state),
and `demo-*.png` (earlier in the work, before all photos were in place).
