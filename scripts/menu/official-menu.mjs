// The official Caffino Grand menu, transcribed from "docs/Menu final copy 1.pdf" (14 pages, dated 15 Dec 2026).
// This is the starting point loaded by import-menu.mjs. After the import the admin (Menu) is where the menu is
// managed; the website reads only the database, never this file.
//
// Dish: [name, price, diet, options]
//   price   rupees as printed; null = printed as "MRP" (stored as 0, shown as "MRP", cannot be ordered online)
//   diet    "V" veg, "N" non-veg, "E" contains egg. The PDF prints no veg / non-veg marks: this comes from the dish
//           name and its heading. Where those do not settle it, the cautious side is used and `check` says so.
//   options { portions: [[name, price], ...], description, featured, check }
//           description only repeats words printed in the PDF. `check` = the restaurant should confirm this entry.
// Names are spelled exactly as printed (including "Strawbeery" and "Kurspu"); only double spaces are closed up.

export const SOURCE = { file: "docs/Menu final copy 1.pdf", pages: 14, menuPages: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14] };

const onRequest = { description: "On request" };
const EGG_OR_NOT = "The PDF does not say whether this contains egg; marked \"contains egg\" to be safe.";
const MEAT_OR_NOT = "The PDF does not say whether this is veg or non-veg; marked non-veg to be safe.";

export const CATEGORIES = [
  { name: "Soups", page: 2, items: [
    ["Veg Manchow Soup", 129, "V"],
    ["Chicken Hot & Sour Soup", 129, "N"],
    ["Chicken Garlic Soup", 129, "N"],
    ["Veg Garlic Soup", 119, "V"],
    ["Corn Soup", 129, "V"],
    ["Tomato Miriyala Soup", 129, "V"],
  ] },
  { name: "Starters", page: 2, items: [
    ["Paneer 65", 239, "V"],
    ["Crispy Paneer", 239, "V"],
    ["Crispy Corn", 239, "V"],
    ["Veg Manchuria", 239, "V"],
  ] },
  { name: "Non-Veg Starters", page: 2, items: [
    ["Egg 65", 219, "E"],
    ["Egg Manchuria", 219, "E"],
    ["Chilli Egg", 219, "E"],
    ["Chicken Majestic", 279, "N"],
    ["Chilli Chicken", 279, "N"],
    ["Chicken Drumsticks", 279, "N"],
    ["Chicken Manchuria", 279, "N"],
    ["Chicken Lollipop", 289, "N"],
    ["Chicken 65", 289, "N"],
    // continues on page 3
    ["Pepper Chicken", 289, "N"],
    ["Honey Chilli Chicken", 289, "N"],
    ["Dragon Chicken", 289, "N"],
    ["Kaju Chicken Pakoda", 299, "N"],
    ["Gongura Chicken", 289, "N"],
    ["Chicken Roast", 299, "N"],
    ["Mutton Roast", 359, "N"],
    ["Chicken Fried Wings", 299, "N"],
  ] },
  { name: "Tandoori", page: 3, items: [
    ["Chicken Tandoori", 279, "N", { portions: [["Half", 279], ["Full", 459]] }],
    ["Chicken Afghani", 290, "N", { portions: [["Half", 290], ["Full", 559]] }],
    ["Chicken Tikka", 279, "N"],
    ["Chicken Malai Kebab", 289, "N"],
    ["Chicken Achari Kabab", 319, "N"],
    ["Paneer Tikka", 259, "V"],
    ["Mushroom Tikka", 279, "V"],
    ["Veg Hariyali Tikka", 279, "V"],
    ["Broccoli Tikka", 359, "V"],
    ["Chicken Shor Tikka", 319, "N"],
    ["Chicken Lasooni Tikka", 319, "N"],
  ] },
  { name: "Indian Roti", page: 4, items: [
    ["Plain Roti", 29, "V"],
    ["Butter Roti", 49, "V"],
    ["Plain Naan", 49, "V"],
    ["Butter Naan", 69, "V"],
    ["Garlic Naan", 69, "V"],
    ["Cheese Naan", 79, "V"],
    ["Olive Cheese Naan", 99, "V"],
    ["Butter Kulcha", 79, "V"],
    ["Aloo Paratha", 79, "V"],
    ["Paneer Paratha", 149, "V"],
    ["Olive Cheese Garlic Naan", 159, "V"],
    ["Cheese Garlic Naan", 119, "V"],
  ] },
  { name: "Veg Biryani", page: 5, description: "Indian Main Course", items: [
    ["Veg Biryani", 229, "V"],
    ["Kaju Biryani", 249, "V"],
    ["Paneer Biryani", 279, "V"],
    ["Gutti Vankaya Biryani", 299, "V"],
    ["Curd Rice", 179, "V"],
    ["Sambar Rice", 219, "V"],
    ["Jeera Rice", 199, "V"],
  ] },
  { name: "Non-Veg Biryani", page: 5, description: "Indian Main Course", items: [
    ["Egg Roast Biryani", 229, "E"],
    ["Special Chicken Biryani", 269, "N"],
    ["Mini Chicken Biryani", 149, "N"],
    ["Fried Chicken Biryani", 299, "N"],
    ["Chicken Joint Biryani", 319, "N"],
    ["Chicken Family Pack", 649, "N"],
    ["Mutton Dum Biryani", 339, "N"],
    ["Mutton Family Pack", 829, "N"],
  ] },
  { name: "Caffino Specials", page: 5, description: "Indian Main Course", items: [
    ["Chicken Pulao", 299, "N", onRequest],
    ["Gongura Pulao", 319, "N", { ...onRequest, check: MEAT_OR_NOT }],
    ["Chicken Boneless Pulao", 319, "N", onRequest],
    ["Caffino Spl Mixed Pulao", 379, "N", { ...onRequest, check: MEAT_OR_NOT }],
    ["Pachi Mirchi Kodi Pulao", 349, "N", onRequest],
    ["Kheema Pulao", 359, "N", onRequest],
    ["Bagara Rice, Dalcha Mutton", 499, "N", onRequest],
    ["Telangana Mutton + Bagara Rice", 449, "N", onRequest],
  ] },
  { name: "Indian Curries", page: 6, items: [
    ["Dal Fry", 179, "V"],
    ["Dal Tadka", 189, "V"],
    ["Mix Veg", 189, "V"],
    ["Aloo Gobi", 179, "V"],
    ["Veg Kolhapuri", 179, "V"],
    ["Mushroom Masala", 189, "V"],
    ["Palak Paneer", 239, "V"],
    ["Paneer Tikka Masala", 229, "V"],
    ["Veg Kadai", 229, "V"],
    ["Cashew Paneer", 239, "V"],
    ["Paneer Butter Masala", 239, "V"],
    ["Kadai Paneer", 239, "V"],
    ["Chicken Masala", 289, "N"],
    ["Chicken Curry", 289, "N"],
    ["Telangana Chicken Curry (Spicy)", 299, "N"],
    ["Kadai Chicken - bone or boneless", 199, "N", { portions: [["Bone", 199], ["Boneless", 319]],
      check: "Printed as \"199/319\" with no labels. Read in the order of the name: bone 199, boneless 319." }],
    ["Butter Chicken", 319, "N"],
    ["Chicken Tikka Masala", 329, "N"],
    ["Mughlai Chicken", 319, "N"],
    ["Gongura Chicken", 299, "N"],
    ["Natukodi Curry", 319, "N", onRequest],
    ["Murgh Musallam Masala (Chef's Special)", 419, "N", { featured: true, portions: [["Smaller portion", 419], ["Larger portion", 749]],
      check: "Printed as \"419 /749\" with no labels. Named neutrally; rename the portions (for example Half / Full)." }],
    ["Telangana Mutton Curry", 349, "N"],
    ["Telangana Mutton Fry", 349, "N"],
    ["Mutton Keema", 339, "N"],
    ["Mutton Kadai", 349, "N"],
    ["Mutton Korma", 349, "N"],
  ] },
  { name: "Combos", page: 7, items: [
    ["Keema Pulao + Sambar Rice + Curd Rice", 449, "N", onRequest],
    ["Chicken Pulao + Sambar Rice + Curd Rice", 429, "N"],
    ["Non-veg Mix Pulao + Sambar Rice + Curd Rice", 459, "N"],
    ["Chicken Sambar Rice + Veg Pulao + Curd Rice", 429, "N"],
  ] },
  { name: "House Special", page: 7, items: [
    ["Veg Rara", 239, "V"],
    ["Kashmiri Veg", 239, "V"],
    ["Veg Maratha", 219, "V"],
    ["Paneer Mughlai", 239, "V"],
  ] },
  { name: "Fried Rice", page: 7, items: [
    ["Veg Fried Rice", 199, "V"],
    ["Veg Noodles", 199, "V"],
    ["Veg Manchurian Dry", 219, "V"],
    ["Chicken Fried Rice", 219, "N"],
    ["Chicken Noodles", 219, "N"],
    ["Chicken Manchuria", 229, "N", { check: "Also printed under Non-Veg Starters at 279. Both entries are kept, each with its own printed price." }],
    ["Double Egg Fried Rice", 229, "E"],
    ["Double Egg Noodles", 229, "E"],
    ["Chicken Schezwan Noodles", 225, "N"],
    ["Chicken Schezwan Rice", 225, "N"],
    ["Schezwan Fried Rice", 219, "V", { check: "No veg / non-veg word in the PDF. Marked veg because \"Chicken Schezwan Rice\" is listed separately." }],
    ["Manchurian Fried Rice", 219, "N", { check: MEAT_OR_NOT }],
    ["Paneer Fried Rice", 229, "V"],
  ] },
  { name: "Sea Food", page: 8, items: [
    ["Garlic Fish", 339, "N"],
    ["Chilli Fish", 339, "N"],
    ["Apollo Fish", 339, "N"],
    ["Chilli Prawns", 349, "N"],
    ["Pepper Prawns", 349, "N"],
    ["Fish & Chips", 319, "N"],
  ] },
  { name: "Chinese Gravy Non-Veg", page: 8, items: [
    ["Chicken Manchurian Gravy", 229, "N"],
    ["Chilli Chicken Gravy", 239, "N"],
    ["Garlic Chicken Gravy", 239, "N"],
    ["Schezwan Chicken Gravy", 229, "N"],
  ] },
  { name: "Chinese Gravy Veg", page: 8, items: [
    ["Veg Manchuria Gravy", 219, "V"],
    ["Chilli Paneer Gravy", 229, "V"],
    ["Paneer Manchurian Gravy", 229, "V"],
  ] },
  { name: "Special Combos", page: 8, items: [
    ["Chicken Fried Rice + Chilli Chicken", 349, "N"],
    ["Chicken Noodles + Chicken Manchurian", 349, "N"],
    ["Schezwan Fried Rice + Chicken Chilli Gravy", 289, "N"],
    ["Mughlai Rice with Kurspu Chicken Gravy", 389, "N", { check: "\"Kurspu\" is spelled as printed; possibly \"Kurkure\" or \"Crispy\"." }],
    ["Veg Fried Rice + Veg Manchuria", 289, "V"],
  ] },
  // Printed as "CONTINENTAL MENU" with the sub-heading "STARTERS". "Starters" alone is already the Indian one above.
  { name: "Continental Starters", page: 9, description: "Continental Menu", items: [
    ["French Fries", 119, "V"],
    ["Garlic Bread / Cheese Garlic Bread", 129, "V", { portions: [["Garlic Bread", 129], ["Cheese Garlic Bread", 129]],
      check: "One line with one price in the PDF. Offered as a choice of the two, both at 129." }],
    ["Cheese Omelette", 89, "E"],
    ["Peri Peri Fries", 139, "V"],
    ["Loaded Fries", 199, "N", { check: MEAT_OR_NOT }],
    ["Chicken Nuggets", 229, "N"],
    ["Chicken Popcorn", 229, "N"],
    ["Cheese Balls", 239, "V"],
  ] },
  { name: "Sandwiches & Burgers", page: 9, description: "Continental Menu", items: [
    ["Veg Grilled Sandwich", 100, "V", { check: "Printed at 100 here and at 99 under Caffino Break Fast. Both entries are kept as printed." }],
    ["Cheese Sandwich", 129, "V"],
    ["Club Sandwich", 159, "N", { check: MEAT_OR_NOT }],
    ["Chicken Grilled Sandwich", 149, "N"],
    ["Veg Burger", 119, "V"],
    ["Crispy Chicken Burger", 199, "N"],
    ["Cheese Burger", 199, "N", { check: MEAT_OR_NOT }],
    ["Chicken Cheese Burger", 199, "N"],
  ] },
  // Printed as "VEG & NON-VEG PASTA" with the sub-heading "STARTERS".
  { name: "Veg & Non-Veg Pasta", page: 10, items: [
    ["White Sauce Pasta", 199, "V", { check: "The heading says \"Veg & Non-Veg Pasta\" with one price and no choice. Marked veg; confirm whether a chicken version exists." }],
    ["Red Sauce Pasta", 259, "V"],
    ["Pink Sauce Pasta", 259, "V"],
    ["Paratha Pasta", 279, "V"],
    ["Pasta Pomodoro", 269, "V"],
    ["Pasta Carbonara", 269, "N", { check: MEAT_OR_NOT }],
    ["Pasta Bolognese", 269, "N", { check: MEAT_OR_NOT }],
  ] },
  { name: "Continental Main Course", page: 10, items: [
    ["Grilled Chicken Steak", 339, "N"],
    ["Chicken Steak with Mushroom Sauce", 399, "N"],
    ["Chicken Sizzles", 339, "N"],
    ["Lamb Steak", 359, "N"],
  ] },
  { name: "Pizza", page: 10, items: [
    ["Margherita Pizza", 170, "V"],
    ["Classic Veg Pizza", 180, "V"],
    ["Mexican Veg Pizza", 199, "V"],
    ["Tomato & Cheese Pizza", 179, "V"],
    ["Special Chicken Pizza", 309, "N"],
    ["BBQ Chicken Pizza", 209, "N"],
    ["Peri Peri Chicken Pizza", 219, "N"],
  ] },
  { name: "Wings", page: 11, items: [
    ["Buffalo Wings", 300, "N"],
    ["BBQ Wings", 300, "N"],
    ["Hot Sauce Wings", 300, "N"],
  ] },
  { name: "Desserts", page: 11, items: [
    ["Banana Pancake", 90, "E", { check: EGG_OR_NOT }],
    ["Pineapple Pancake", 90, "E", { check: EGG_OR_NOT }],
    ["Mixed Fruit Pancake", 100, "E", { check: EGG_OR_NOT }],
    ["Lemon Honey Pancake", 90, "E", { check: EGG_OR_NOT }],
    ["Banana Honey Pancake", 90, "E", { check: EGG_OR_NOT }],
    ["Banana Chocolate Pancake", 100, "E", { check: EGG_OR_NOT }],
    ["Chocolate Honey Pancake", 100, "E", { check: EGG_OR_NOT }],
    ["Lemon Sugar Pancake", 80, "E", { check: EGG_OR_NOT }],
    ["Nutella Pancake", 120, "E", { check: EGG_OR_NOT }],
  ] },
  { name: "Ice Cream", page: 11, items: [
    ["Green Pista", 79, "V"],
    ["Black Currant", 89, "V"],
    ["Chocolate", 89, "V"],
    ["Vanilla", 59, "V"],
    ["Strawbeery", 59, "V", { check: "Spelled \"Strawbeery\" in the PDF and kept as printed; probably \"Strawberry\"." }],
    ["Butterscotch", 79, "V"],
  ] },
  { name: "Beverages", page: 11, items: [
    ["Water Bottle", null, "V", { check: "Printed as MRP, so there is no price to charge online. Enter a price in the admin to sell it online." }],
    ["Soft Drinks", null, "V", { check: "Printed as MRP, so there is no price to charge online. Enter a price in the admin to sell it online." }],
  ] },
  { name: "Hot Coffee", page: 13, items: [
    ["Espresso", 79, "V"],
    ["Double Espresso", 99, "V"],
    ["Americano", 99, "V"],
    ["Cappuccino", 119, "V"],
    ["Café Latte", 129, "V"],
    ["Flat White", 139, "V"],
    ["Café Mocha", 149, "V"],
    ["Vanilla Latte", 149, "V"],
    ["Caramel Latte", 149, "V"],
    ["Hazelnut Latte", 159, "V"],
    ["Spanish Latte", 159, "V"],
  ] },
  { name: "Iced Coffee", page: 13, items: [
    ["Iced Americano", 109, "V"],
    ["Iced Latte", 139, "V"],
    ["Iced Vanilla Latte", 149, "V"],
    ["Iced Caramel Latte", 149, "V"],
    ["Iced Mocha", 159, "V"],
    ["Iced Spanish Latte", 159, "V"],
  ] },
  { name: "Chocolate & Matcha", page: 13, items: [
    ["Classic Hot Chocolate", 139, "V"],
    ["Dark Hot Chocolate", 159, "V"],
    ["Hot Matcha Latte", 159, "V"],
    ["Iced Matcha Latte", 179, "V"],
  ] },
  { name: "Caffino Break Fast", page: 14, items: [
    ["French Fries", 119, "V"],
    ["Garlic Bread / Cheese Garlic Bread", 129, "V", { portions: [["Garlic Bread", 129], ["Cheese Garlic Bread", 129]],
      check: "One line with one price in the PDF. Offered as a choice of the two, both at 129." }],
    ["Cheese Omelette", 89, "E"],
    ["Scrambled eggs", 99, "E"],
    ["Protein Half Boiled", 69, "E", { check: "Read as half-boiled eggs; the PDF does not say." }],
    ["white Sauce Pasta", 199, "V"],
    ["Red Sauce Pasta", 259, "V"],
    ["Paratha Pasta", 279, "V"],
    ["Veg Grilled Sandwich", 99, "V"],
    ["Cheese Sandwich", 129, "V"],
    ["Club Sandwich", 159, "N", { check: MEAT_OR_NOT }],
    ["Jam Sandwich", 129, "V"],
    ["Peanut Sandwich", 89, "V"],
    ["Avocado Toast", 149, "V"],
  ] },
];

export const slugify = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/'/g, "").replace(/&|\+/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const DIET = { V: "VEG", N: "NON_VEG", E: "EGG" };

/** Flat rows for the importer, the photo script and the checks. A repeated dish name gets its category in the slug. */
export function buildRows() {
  const seen = new Set();
  const categories = []; const items = []; const options = [];
  CATEGORIES.forEach((c, ci) => {
    const category = slugify(c.name);
    categories.push({ name: c.name, slug: category, description: c.description ?? null, sort: ci + 1, page: c.page });
    c.items.forEach(([name, price, diet, o = {}], i) => {
      let slug = slugify(name);
      if (seen.has(slug)) slug = `${slug}-${category}`;
      if (seen.has(slug)) throw new Error(`Two dishes would share the address "${slug}"`);
      seen.add(slug);
      items.push({ slug, name, category, price: price ?? 0, mrp: price === null, dietType: DIET[diet], description: o.description ?? null,
        featured: !!o.featured, check: o.check ?? null, portions: o.portions ?? [], sort: i + 1 });
      (o.portions ?? []).forEach(([pname, pprice], k) => options.push({ item: slug, kind: "PORTION", name: pname, price: pprice, isDefault: k === 0, sort: k + 1 }));
    });
  });
  return { categories, items, options };
}
