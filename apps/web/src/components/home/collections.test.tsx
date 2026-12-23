import { describe, expect, it } from "vitest";
import type { MenuCategory, MenuItemSummary } from "@/lib/types";
import { collectionsFor } from "./MenuCollections";

// Test fixtures only.
const cat = (name: string, slug: string): MenuCategory => ({ id: slug, name, slug, description: null, imageUrl: null, itemCount: 0 });
const dish = (name: string, categorySlug: string, o: Partial<MenuItemSummary> = {}): MenuItemSummary => ({
  id: name, slug: name.toLowerCase().replace(/\s+/g, "-"), name, description: null, imageUrl: null, dietType: "VEG", price: "100.00", currency: "INR",
  available: true, featured: false, categorySlug, categoryName: categorySlug, ...o,
});

describe("homepage collections", () => {
  const categories = [cat("Pizza", "pizza"), cat("Burgers & Sandwiches", "burgers"), cat("Desserts", "desserts"), cat("Soups", "soups")];

  it("groups dishes under themes by the restaurant's own category names, bestsellers first, unavailable last", () => {
    const items = [
      dish("P1", "pizza"), dish("P2", "pizza", { available: false }), dish("P3", "pizza", { bestseller: true }),
      dish("B1", "burgers", { featured: true }), dish("S1", "soups"), dish("S2", "soups"), dish("S3", "soups"),
    ];
    const out = collectionsFor(categories, items);
    expect(out.map((c) => c.key)).toEqual(["pizza-burgers"]); // soups match no theme; desserts has no dishes
    expect(out[0].categories.map((c) => c.slug)).toEqual(["pizza", "burgers"]);
    expect(out[0].items.map((i) => i.name)).toEqual(["P3", "B1", "P1", "P2"]);
  });

  it("leaves a theme out when the menu has fewer than three dishes for it, and never shows more than eight", () => {
    expect(collectionsFor(categories, [dish("D1", "desserts"), dish("D2", "desserts")])).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => dish(`D${i}`, "desserts"));
    expect(collectionsFor(categories, many)[0].items).toHaveLength(8);
    expect(collectionsFor([], many)).toEqual([]);
  });
});
