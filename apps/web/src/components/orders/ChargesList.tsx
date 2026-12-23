import { cn } from "@/lib/cn";
import { formatInr } from "@/lib/format";
import type { Charges } from "@/lib/orders";

/**
 * Bill rows from the Cart / Checkout designs: subtotal, GST, packaging, coupon discount and total.
 * Rows for charges the restaurant has not configured are not shown (nothing is invented); an
 * inclusive GST is shown as information under the subtotal.
 */
export function ChargesList({ charges, couponCode, totalLabel = "Total payable", className }: {
  charges: Charges;
  couponCode?: string | null;
  totalLabel?: string;
  className?: string;
}) {
  const hasDiscount = Number(charges.discountAmount) > 0;
  return (
    <dl className={cn("flex flex-col gap-3 text-body-sm", className)}>
      <Row label="Subtotal" value={formatInr(charges.subtotal)} />
      {hasDiscount ? (
        <Row label={couponCode ? `Coupon discount (${couponCode})` : "Coupon discount"} value={`– ${formatInr(charges.discountAmount)}`} accent />
      ) : null}
      {charges.taxRatePercent !== null && !charges.taxIncluded ? (
        <Row label={`Taxes (GST ${trimRate(charges.taxRatePercent)}%)`} value={formatInr(charges.taxAmount)} />
      ) : null}
      {charges.taxRatePercent !== null && charges.taxIncluded && charges.taxIncludedAmount ? (
        <Row label={`Includes GST ${trimRate(charges.taxRatePercent)}%`} value={formatInr(charges.taxIncludedAmount)} muted />
      ) : null}
      {charges.packagingConfigured ? <Row label="Packaging charges" value={formatInr(charges.packagingAmount)} /> : null}
      <div className="mt-1 flex items-center justify-between gap-4 border-t border-line pt-4">
        <dt className="text-body font-semibold text-ink">{totalLabel}</dt>
        <dd className="money text-h3 text-ink lining-nums" data-testid="total-payable">{formatInr(charges.total)}</dd>
      </div>
    </dl>
  );
}

function Row({ label, value, accent, muted }: { label: string; value: string | null; accent?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className={muted ? "text-muted" : "text-ink-soft"}>{label}</dt>
      <dd className={cn("tabular-nums", accent ? "text-brand-green" : muted ? "text-muted" : "text-ink")}>{value}</dd>
    </div>
  );
}

function trimRate(rate: string): string {
  return rate.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}
