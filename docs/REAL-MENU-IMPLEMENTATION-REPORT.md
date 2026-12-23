# Official menu: implementation report

Date: 2026-12-16. Source: `docs/Menu final copy 1.pdf`.

The invented demo menu is gone. The customer website and the admin now show the 228 dishes in 29 categories printed in the PDF,
read from the database. Customers, orders, payments and bookings are unchanged.

## 1. PDF extraction

| | |
| --- | --- |
| Pages | 14 (12 menu pages, the cover, a contact page) |
| Categories | 29 |
| Dishes | 228 |
| Dishes with a printed price | 226 |
| Without a price (printed "MRP") | 2: Water Bottle, Soft Drinks |
| Entries to confirm with the restaurant | 31 (section 12) |

Every page was read by eye, and `scripts/menu/verify-pdf.mjs` compared every name and price with the PDF's own text: no
differences. Nothing was added that the PDF does not say. It has almost no descriptions, so most dishes have none.

## 2. Categories

| # | Category | Dishes | Prices | With a photo |
| --- | --- | --- | --- | --- |
| 1 | Soups | 6 | ₹119–₹129 | 5 |
| 2 | Starters | 4 | ₹239 | 1 |
| 3 | Non-Veg Starters | 17 | ₹219–₹359 | 13 |
| 4 | Tandoori | 11 | ₹259–₹359 | 9 |
| 5 | Indian Roti | 12 | ₹29–₹159 | 8 |
| 6 | Veg Biryani | 7 | ₹179–₹299 | 2 |
| 7 | Non-Veg Biryani | 8 | ₹149–₹829 | 8 |
| 8 | Caffino Specials | 8 | ₹299–₹499 | 4 |
| 9 | Indian Curries | 27 | ₹179–₹419 | 19 |
| 10 | Combos | 4 | ₹429–₹459 | 0 |
| 11 | House Special | 4 | ₹219–₹239 | 1 |
| 12 | Fried Rice | 13 | ₹199–₹229 | 9 |
| 13 | Sea Food | 6 | ₹319–₹349 | 4 |
| 14 | Chinese Gravy Non-Veg | 4 | ₹229–₹239 | 3 |
| 15 | Chinese Gravy Veg | 3 | ₹219–₹229 | 1 |
| 16 | Special Combos | 5 | ₹289–₹389 | 1 |
| 17 | Continental Starters | 8 | ₹89–₹239 | 6 |
| 18 | Sandwiches & Burgers | 8 | ₹100–₹199 | 8 |
| 19 | Veg & Non-Veg Pasta | 7 | ₹199–₹279 | 5 |
| 20 | Continental Main Course | 4 | ₹339–₹399 | 1 |
| 21 | Pizza | 7 | ₹170–₹309 | 4 |
| 22 | Wings | 3 | ₹300 | 3 |
| 23 | Desserts | 9 | ₹80–₹120 | 7 |
| 24 | Ice Cream | 6 | ₹59–₹89 | 4 |
| 25 | Beverages | 2 | MRP | 1 |
| 26 | Hot Coffee | 11 | ₹79–₹159 | 11 |
| 27 | Iced Coffee | 6 | ₹109–₹159 | 6 |
| 28 | Chocolate & Matcha | 4 | ₹139–₹179 | 4 |
| 29 | Caffino Break Fast | 14 | ₹69–₹279 | 11 |

## 3. How the PDF maps to the data

| PDF | Database |
| --- | --- |
| Section heading | Category, in PDF order. Two headings are both "Starters"; the second is "Continental Starters". |
| Dish name | Name exactly as printed, including unusual spellings |
| One price | Base price |
| Half / Full and other double prices | Portions (12 rows on 6 dishes); the first is the default |
| "MRP" | Price 0, shown as "MRP" and not orderable online |
| "(on Request)" | Description "On request" |
| "Chef's Special" | Featured. No dish is marked Bestseller or New, because the PDF marks none. |
| Veg / non-veg | The PDF prints no marks. Taken from the dish name; unclear dishes got the cautious mark and are in section 12. |

The PDF lists no add-ons, so none were created. The note "Selected items may require additional preparation time" is
shown under the menu.

## 4. Photos

- **159 dishes have a photo, 69 show the branded placeholder.** Each photo was chosen by eye and used for one dish only; the same dish
  repeated under breakfast shares its photo.
- Sources: 132 Unsplash, 27 public domain (CC0). Credits: `apps/web/public/menu/credits.json`.
- **They are stock photos of similar food, not Caffino Grand's dishes.** Replace them with your own when you can.
- WebP files, resized and lazy-loaded per screen by Next.js.

Dishes without a photo:

- **Soups:** Chicken Garlic Soup
- **Starters:** Paneer 65, Crispy Paneer, Crispy Corn
- **Non-Veg Starters:** Egg 65, Egg Manchuria, Chilli Egg, Gongura Chicken
- **Tandoori:** Veg Hariyali Tikka, Broccoli Tikka
- **Indian Roti:** Cheese Naan, Olive Cheese Naan, Olive Cheese Garlic Naan, Cheese Garlic Naan
- **Veg Biryani:** Kaju Biryani, Paneer Biryani, Gutti Vankaya Biryani, Sambar Rice, Jeera Rice
- **Caffino Specials:** Gongura Pulao, Caffino Spl Mixed Pulao, Pachi Mirchi Kodi Pulao, Kheema Pulao
- **Indian Curries:** Veg Kolhapuri, Mushroom Masala, Cashew Paneer, Telangana Chicken Curry (Spicy), Kadai Chicken - bone or boneless, Gongura Chicken, Telangana Mutton Fry, Mutton Keema
- **Combos:** Keema Pulao + Sambar Rice + Curd Rice, Chicken Pulao + Sambar Rice + Curd Rice, Non-veg Mix Pulao + Sambar Rice + Curd Rice, Chicken Sambar Rice + Veg Pulao + Curd Rice
- **House Special:** Veg Rara, Kashmiri Veg, Veg Maratha
- **Fried Rice:** Chicken Fried Rice, Chicken Manchuria, Double Egg Noodles, Paneer Fried Rice
- **Sea Food:** Chilli Fish, Apollo Fish
- **Chinese Gravy Non-Veg:** Garlic Chicken Gravy
- **Chinese Gravy Veg:** Veg Manchuria Gravy, Paneer Manchurian Gravy
- **Special Combos:** Chicken Fried Rice + Chilli Chicken, Chicken Noodles + Chicken Manchurian, Mughlai Rice with Kurspu Chicken Gravy, Veg Fried Rice + Veg Manchuria
- **Continental Starters:** Cheese Omelette, Chicken Nuggets
- **Veg & Non-Veg Pasta:** Pink Sauce Pasta, Paratha Pasta
- **Continental Main Course:** Grilled Chicken Steak, Chicken Steak with Mushroom Sauce, Chicken Sizzles
- **Pizza:** Mexican Veg Pizza, Special Chicken Pizza, BBQ Chicken Pizza
- **Desserts:** Pineapple Pancake, Lemon Sugar Pancake
- **Ice Cream:** Green Pista, Butterscotch
- **Beverages:** Water Bottle
- **Caffino Break Fast:** Cheese Omelette, Paratha Pasta, Peanut Sandwich

## 5. Database

| | `caffino_grand` (real, used by the app) | `caffino_grand_demo` |
| --- | --- | --- |
| Before | 1 category, 1 dish | 15 categories, 144 dishes |
| After | 29 categories, 228 dishes, 12 portions | the same |
| Customers / orders / order lines | 99 / 4 / 4, unchanged | unchanged |

- **Backups:** `backups/2026-12-16-before-official-menu/` (both databases, restored into a test database and compared before
  the import, plus a copy of the changed source folders). The importer also wrote its own backup before each run.
- The import is one transaction. It compares the customer, order, payment, booking and coupon tables before and after,
  and saves nothing if they differ. No reset command and no schema migration was used.
- Running it again added nothing. Paneer Tikka, the dish in past orders, was updated in place (₹249 → ₹259); those orders
  keep ₹249.
- One old order line, "E2E Test Lassi", points to no dish. It was like that before the import.

## 6. Dummy data removed

- The old dishes, categories and options in both databases.
- `scripts/demo/demo-menu.mjs`, `seed-demo.mjs` and `photos.mjs`, so no seed can bring the old dishes back.
- The old menu photos and their masters.
- Homepage texts that did not fit the real menu ("thick shakes and coolers", "meals for two, four…").

Test fixtures in the test files stay. Tools and instructions: `scripts/menu/README.md`.

## 7. Admin

- New: move dishes up and down within a category; photo field for categories; photo thumbnail and Bestseller / New
  badges in the dish list; "MRP" shown for price 0.
- New dishes go to the end of their category.
- Already there and still working: add, edit and remove dishes and categories, prices, portions, add-ons, availability,
  veg / non-veg / egg, Featured, Bestseller, New, category order.
- A dish is removed by archiving it, so past orders keep their link. A category can be deleted only if it never held a dish.

## 8. Customer website

- MRP items say "MRP" and explain that they are sold at the counter; they come last when sorting by price.
- Featured and New filters, shown only when such dishes exist.
- With 29 categories, the current one is scrolled into view on phones.
- Homepage: new "Chinese & Fried Rice" and "Breakfast" rows. Bestsellers, Offers and New stay hidden until you mark dishes.

## 9. Cart and checkout

`apps/web/e2e/official-menu-orders.mjs`, against the demo database: 16 of 16 passed.

- The server price equals the published price for all 228 dishes.
- Portions, an add-on, quantity up and down, removing a line, subtotal, a 10% coupon, total.
- Prices sent by the browser are ignored, and an order with a changed total is refused.
- Unavailable dishes, MRP items and dishes from the old menu are refused with a clear message.
- One order was placed (pay at pickup). Changing the price afterwards did not change that order.

Online payment was not tested; Razorpay was switched off.

## 10. Tests

| Check | Result |
| --- | --- |
| Backend tests | 325 passed |
| Web tests | 429 passed |
| Lint, typecheck, production build | passed |
| Menu in the browser (`premium-menu-check.mjs`) | every filter, search and sort matches the data; all 187 photo addresses work |
| Layout at 320, 375, 390, 430, 768, 1024, 1440, 1920 and 2560px | home, menu, one category and one dish page: no sideways scrolling, broken photos or console errors |
| Admin change → customer site (`official-menu-admin.mjs`) | 8 of 8 passed |
| Accessibility scan (WCAG A/AA) | one finding, see section 11 |

One existing table-booking test failed between 10:00 and 20:00 UTC because it looked for "T1" in the whole response,
including the time. The test was corrected; the booking code was not changed.

## 11. Outstanding

1. Confirm the entries in section 12.
2. **Contact details differ.** The PDF has +91 96526 56161 and "10-4-30/A/1/2 Bank Colony Karimnagar, Old DMart to Arapally
   Road, Opposite EN Garden". The site settings have +91 63027 41063 and "Dmart Line Karimnagar". Nothing was changed.
3. 69 dishes need a photo. The admin has no file upload: a photo is a path on the site or an https address.
4. Unsplash asks for downloads made through its API to be reported to it. That needs the Unsplash key and was not done.
5. The WhatsApp button's spoken name does not contain its visible text "Chat on WhatsApp" (accessibility). It was there before.

## 12. Entries to confirm

| Dish | Why |
| --- | --- |
| Gongura Pulao (Caffino Specials), Caffino Spl Mixed Pulao (Caffino Specials), Manchurian Fried Rice (Fried Rice), Loaded Fries (Continental Starters), Club Sandwich (Sandwiches & Burgers), Cheese Burger (Sandwiches & Burgers), Pasta Carbonara (Veg & Non-Veg Pasta), Pasta Bolognese (Veg & Non-Veg Pasta), Club Sandwich (Caffino Break Fast) | The PDF does not say whether this is veg or non-veg; marked non-veg to be safe. |
| Kadai Chicken - bone or boneless (Indian Curries) | Printed as "199/319" with no labels. Read in the order of the name: bone 199, boneless 319. |
| Murgh Musallam Masala (Chef's Special) (Indian Curries) | Printed as "419 /749" with no labels. Named neutrally; rename the portions (for example Half / Full). |
| Chicken Manchuria (Fried Rice) | Also printed under Non-Veg Starters at 279. Both entries are kept, each with its own printed price. |
| Schezwan Fried Rice (Fried Rice) | No veg / non-veg word in the PDF. Marked veg because "Chicken Schezwan Rice" is listed separately. |
| Mughlai Rice with Kurspu Chicken Gravy (Special Combos) | "Kurspu" is spelled as printed; possibly "Kurkure" or "Crispy". |
| Garlic Bread / Cheese Garlic Bread (Continental Starters), Garlic Bread / Cheese Garlic Bread (Caffino Break Fast) | One line with one price in the PDF. Offered as a choice of the two, both at 129. |
| Veg Grilled Sandwich (Sandwiches & Burgers) | Printed at 100 here and at 99 under Caffino Break Fast. Both entries are kept as printed. |
| White Sauce Pasta (Veg & Non-Veg Pasta) | The heading says "Veg & Non-Veg Pasta" with one price and no choice. Marked veg; confirm whether a chicken version exists. |
| Banana Pancake (Desserts), Pineapple Pancake (Desserts), Mixed Fruit Pancake (Desserts), Lemon Honey Pancake (Desserts), Banana Honey Pancake (Desserts), Banana Chocolate Pancake (Desserts), Chocolate Honey Pancake (Desserts), Lemon Sugar Pancake (Desserts), Nutella Pancake (Desserts) | The PDF does not say whether this contains egg; marked "contains egg" to be safe. |
| Strawbeery (Ice Cream) | Spelled "Strawbeery" in the PDF and kept as printed; probably "Strawberry". |
| Water Bottle (Beverages), Soft Drinks (Beverages) | Printed as MRP, so there is no price to charge online. Enter a price in the admin to sell it online. |
| Protein Half Boiled (Caffino Break Fast) | Read as half-boiled eggs; the PDF does not say. |

Correct any of these in the admin under Menu.
