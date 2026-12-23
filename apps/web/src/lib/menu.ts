import type { FoodCardItem } from "@/components/food/FoodCard";
import { formatInr } from "./format";
import type { MenuItemSummary, MenuOption } from "./types";

export function toFoodCardItem(i: MenuItemSummary): FoodCardItem {
  return {
    id: i.id,
    name: i.name,
    description: i.description,
    price: i.price,
    dietType: i.dietType,
    imageUrl: i.imageUrl,
    originalPrice: i.originalPrice ?? null,
    bestseller: i.bestseller ?? false,
    newArrival: i.newArrival ?? false,
    available: i.available,
    href: `/menu/item/${i.slug}`,
  };
}

/**
 * Decimal-string money → integer paise, e.g. "249.5" → 24950. Item totals are computed in integers
 * so no floating-point error can creep in (the server recalculates every price at checkout anyway).
 */
export function toPaise(amount: string): number {
  const [rupees, paise = ""] = amount.trim().split(".");
  const sign = rupees.startsWith("-") ? -1 : 1;
  return sign * (Math.abs(parseInt(rupees, 10) || 0) * 100 + parseInt((paise + "00").slice(0, 2), 10));
}

/** The menu prints "MRP" instead of an amount for some items (bottled water, soft drinks). They are stored with price 0. */
export const MRP_LABEL = "MRP";
export const isMrp = (price: string | number | null | undefined): boolean =>
  price !== null && price !== undefined && price !== "" && Number(price) === 0;

/** Price text for the menu: "₹259", or "MRP" when the menu prints no amount. Never "₹0". */
export const priceText = (price: string | null | undefined): string | null => (isMrp(price) ? MRP_LABEL : formatInr(price));

export function fromPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Unit price for a selection: chosen portion replaces the base price; add-ons are added. */
export function unitPricePaise(basePrice: string, portion: MenuOption | undefined, addOns: MenuOption[]): number {
  const base = portion ? toPaise(portion.price) : toPaise(basePrice);
  return addOns.reduce((sum, a) => sum + toPaise(a.price), base);
}
