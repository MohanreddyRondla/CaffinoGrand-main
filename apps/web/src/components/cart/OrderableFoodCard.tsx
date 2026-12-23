"use client";

import { useEffect, useState } from "react";
import { FoodCard } from "@/components/food/FoodCard";
import { useRestaurant } from "@/hooks/useSiteData";
import { isMrp, toFoodCardItem } from "@/lib/menu";
import { ONLINE_ORDERING_AVAILABLE } from "@/lib/site";
import type { MenuItemSummary } from "@/lib/types";
import { cartStore, lineKey, useCart } from "@/lib/cart";
import { useAddToCart } from "./useAddToCart";

/**
 * Food card with the design's "Add to Cart" when online ordering is open. Dishes with portions or
 * add-ons link to the dish page to choose them ("Choose options"); while ordering is closed every
 * card links to the dish ("View details"), as in Phase 5.
 * Once a simple dish is in the cart, its card shows − n + instead of the Add button; the quantity is the
 * real cart line (the same one the cart page shows), and − at 1 removes it.
 */
export function OrderableFoodCard({ item, layout = "grid", className }: { item: MenuItemSummary; layout?: "grid" | "row"; className?: string }) {
  const restaurant = useRestaurant();
  const add = useAddToCart();
  const open = ONLINE_ORDERING_AVAILABLE && !!restaurant?.ordering.acceptingOrders;
  const href = `/menu/item/${item.slug}`;
  const card = toFoodCardItem(item);
  const cart = useCart();
  // The cart line a one-tap add creates: this dish with no portion, add-on or note.
  const key = lineKey({ menuItemId: item.id, portionId: null, addOnIds: [], note: null });
  const inCart = cart.lines.find((l) => l.key === key)?.quantity ?? 0;
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(false), 1600);
    return () => window.clearTimeout(t);
  }, [added]);

  // An item sold at MRP has no price to charge online, so its card only links to the dish page.
  if (!open || item.hasOptions || !item.available || isMrp(item.price)) {
    // One word per kind of action on every card: "Customize" for a dish with portions or add-ons, "View" otherwise.
    const customize = open && item.hasOptions && item.available;
    return <FoodCard item={card} layout={layout} className={className} cta={{ label: customize ? "Customize" : "View", name: customize ? "Customize" : "View details", href }} />;
  }
  return (
    <FoodCard
      item={card}
      layout={layout}
      className={className}
      added={added}
      quantity={inCart}
      // Removing the dish (0) also drops the brief "Added" label, so the button reads "Add to Cart" again.
      onQuantityChange={(q) => { cartStore.setQuantity(key, q); if (q < 1) setAdded(false); }}
      onAddToCart={() =>
        add({
          menuItemId: item.id, portionId: null, addOnIds: [], quantity: 1, note: null,
          name: item.name, slug: item.slug, dietType: item.dietType, imageUrl: item.imageUrl,
          portionName: null, addOnNames: [], unitPrice: item.price,
        }) && setAdded(true)
      }
    />
  );
}
