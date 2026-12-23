import { cn } from "@/lib/cn";
import { formatInr } from "@/lib/format";
import { priceText } from "@/lib/menu";

/**
 * Price in rupees (Foundations: Price 20 Bold, Price Large 28 Bold). The amount comes from the API
 * as a decimal string. A missing price is never shown as ₹0: `fallback` is shown instead. A price of 0 is
 * shown as "MRP" (the menu prints no amount for it).
 */
export function PriceDisplay({ amount, size = "md", strikeAmount, fallback = "Price not set", className }: {
  amount: string | number | null | undefined;
  size?: "sm" | "md" | "lg";
  /** Original price, shown struck through (discounts). */
  strikeAmount?: string | number | null;
  fallback?: string;
  className?: string;
}) {
  const text = priceText(amount === null || amount === undefined ? null : String(amount));
  const struck = formatInr(strikeAmount);
  const sizeClass = size === "lg" ? "text-price-lg" : size === "sm" ? "text-body" : "text-price";
  if (!text) return <span className={cn("text-body-sm text-muted", className)}>{fallback}</span>;
  return (
    <span className={cn("inline-flex items-baseline gap-2 font-bold text-ink tabular-nums", sizeClass, className)}>
      {text}
      {struck ? (
        <s className="text-body-sm font-normal text-muted">
          <span className="sr-only">was </span>
          {struck}
        </s>
      ) : null}
    </span>
  );
}
