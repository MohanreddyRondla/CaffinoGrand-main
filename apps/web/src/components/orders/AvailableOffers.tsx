"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDownIcon, TagIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { formatInr } from "@/lib/format";
import { orderingApi, type CartLineInput, type CouponOffer, type Fulfilment } from "@/lib/orders";

/** "Until 30 Nov" in restaurant time. */
function until(iso: string): string {
  return `Until ${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(new Date(iso))}`;
}

function conditions(o: CouponOffer): string[] {
  return [
    o.minOrderAmount ? `Minimum order ${formatInr(o.minOrderAmount)}` : null,
    o.pickupMethod === "SELF_PICKUP" ? "Self pickup only" : o.pickupMethod === "DRIVE_IN" ? "Drive-in pickup only" : null,
    o.selectedDishesOnly ? "On selected dishes" : null,
    o.validUntil ? until(o.validUntil) : null,
  ].filter((x): x is string => x !== null);
}

/**
 * "Available offers" under the coupon field: the coupons the restaurant chose to list, each with its
 * conditions, how far this cart is from the minimum order, and one-tap Apply. Collapsed until asked
 * for, and absent altogether when there is nothing to offer, so the cart stays uncluttered. The list
 * and every eligibility answer come from the server.
 */
export function AvailableOffers({ lines, fulfilment, appliedCode, onApply, className }: {
  lines: CartLineInput[];
  fulfilment: Fulfilment;
  appliedCode: string | null;
  onApply: (code: string) => void;
  className?: string;
}) {
  const [offers, setOffers] = useState<CouponOffer[]>([]);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const seq = useRef(0);
  const request = useMemo(() => JSON.stringify({ lines, fulfilment }), [lines, fulfilment]);

  useEffect(() => {
    const body = JSON.parse(request) as { lines: CartLineInput[]; fulfilment: Fulfilment };
    const id = ++seq.current;
    if (body.lines.length === 0) return;
    const timer = setTimeout(() => {
      orderingApi.offers(body.lines, body.fulfilment).then(
        (list) => { if (id === seq.current) setOffers(list); },
        // Offers are a convenience: if they cannot be loaded the coupon field still works by itself.
        () => { if (id === seq.current) setOffers([]); },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [request]);

  if (lines.length === 0 || offers.length === 0) return null;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 items-center gap-2 self-start rounded-sm text-body-sm font-semibold text-brand-green underline-offset-2 hover:underline">
        <TagIcon size={18} />
        {open ? "Hide offers" : `View available offers (${offers.length})`}
        <ChevronDownIcon size={16} className={cn("transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open ? (
        <ul id={panelId} className="flex flex-col gap-3">
          {offers.map((o) => {
            const applied = appliedCode === o.code;
            const min = o.minOrderAmount ? Number(o.minOrderAmount) : 0;
            const have = Number(o.cartSubtotal);
            const short = o.reasonCode === "COUPON_MIN_ORDER" && min > 0;
            return (
              <li key={o.code} className={cn("flex flex-col gap-2 rounded-md border bg-white p-4", applied ? "border-brand-green/40" : "border-line")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="self-start rounded-sm border border-dashed border-brand-green/50 bg-brand-green-soft px-2 py-0.5 font-mono text-body-sm font-semibold tracking-wide text-brand-green-deep">{o.code}</span>
                    <p className="text-body font-semibold text-ink">{o.headline}{o.name ? <span className="font-normal text-ink-soft"> · {o.name}</span> : null}</p>
                  </div>
                  {applied ? (
                    <span className="shrink-0 text-body-sm font-semibold text-brand-green-deep">Applied</span>
                  ) : o.eligible ? (
                    <button type="button" onClick={() => onApply(o.code)} aria-label={`Apply ${o.code}`}
                      className="inline-flex h-10 shrink-0 items-center rounded-md border border-brand-green px-4 text-body-sm font-semibold text-brand-green transition-colors hover:bg-brand-green-soft">
                      Apply
                    </button>
                  ) : null}
                </div>
                {o.description ? <p className="text-body-sm text-ink-soft">{o.description}</p> : null}
                {conditions(o).length > 0 ? <p className="text-caption text-muted">{conditions(o).join(" · ")}</p> : null}
                {o.eligible && !applied && o.discountAmount ? (
                  <p className="text-caption font-semibold text-brand-green-deep">Saves {formatInr(o.discountAmount)} on this cart</p>
                ) : null}
                {short ? (
                  <div className="flex flex-col gap-1.5">
                    <div role="progressbar" aria-label={`Progress to the minimum order for ${o.code}`} aria-valuemin={0} aria-valuemax={min} aria-valuenow={Math.min(have, min)}
                      className="h-1.5 overflow-hidden rounded-full bg-cream">
                      <div className="h-full rounded-full bg-brand-gold transition-[width] duration-200" style={{ width: `${Math.min(100, Math.round((have / min) * 100))}%` }} />
                    </div>
                    <p className="text-caption text-ink-soft">
                      <span className="tabular-nums">{formatInr(have)} / {formatInr(min)}</span> reached. Add {formatInr(min - have)} more to use it.
                    </p>
                  </div>
                ) : !o.eligible && o.reason ? (
                  <p className="text-caption text-ink-soft">{o.reason}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
