"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Field";
import { Drawer } from "@/components/ui/Modal";
import { ApiError } from "@/lib/api";
import {
  adminCouponApi, COUPON_STATUS_LABEL, formatIstDateTime, PICKUP_LABEL, redemptionsCsv, usageLabel,
  type AdminCoupon, type CouponDetail,
} from "@/lib/coupons";
import { formatInr } from "@/lib/format";

/** A calendar day typed in the admin, as the instant it starts (or, for the end of a range, the next day starts) in IST. */
function dayBound(day: string, end: boolean): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const d = new Date(`${day}T00:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return null;
  if (end) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

/**
 * One coupon: its rules in plain words, how it has performed, and every order that used it.
 * Analytics and history follow the date range; cancelled orders show as reversed and are not counted.
 */
export function CouponDetailDrawer({ couponId, onClose, onEdit }: {
  couponId: string | null;
  onClose: () => void;
  onEdit: (coupon: AdminCoupon) => void;
}) {
  const [detail, setDetail] = useState<CouponDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [nonce, setNonce] = useState(0);
  const request = useRef(0);

  useEffect(() => {
    if (!couponId) return;
    const id = ++request.current;
    adminCouponApi.detail(couponId, { from: dayBound(from, false), to: dayBound(to, true) }).then(
      (d) => { if (id === request.current) { setDetail(d); setError(null); } },
      (e: ApiError) => { if (id === request.current) setError(e.message); },
    );
  }, [couponId, from, to, nonce]);

  const close = () => { setDetail(null); setError(null); setFrom(""); setTo(""); onClose(); };
  const shown = detail && detail.coupon.id === couponId ? detail : null;
  const c = shown?.coupon;
  const a = shown?.analytics;
  const ranged = from !== "" || to !== "";

  function exportCsv() {
    if (!shown) return;
    const blob = new Blob([`﻿${redemptionsCsv(shown.coupon.code, shown.redemptions)}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `coupon-${shown.coupon.code.toLowerCase()}-redemptions.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Drawer open={!!couponId} onClose={close} title={c ? c.code : "Coupon"} width={640}
      description={c?.name ?? undefined}
      footer={c ? (
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          <Button variant="outline" onClick={close}>Close</Button>
          <Button onClick={() => onEdit(c)}>Edit coupon</Button>
        </div>
      ) : undefined}>
      {error && !shown ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-body-sm text-error">{error}</p>
          <Button variant="outline" onClick={() => setNonce((n) => n + 1)}>Try again</Button>
        </div>
      ) : !shown || !c || !a ? (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading coupon">
          <Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /><Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-label="Coupon rules" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-display text-h3 font-bold text-ink">{c.headline}</p>
              <Badge tone={c.status === "ACTIVE" ? "success" : c.status === "SCHEDULED" ? "info" : c.status === "DISABLED" ? "warning" : c.status === "EXHAUSTED" ? "error" : "neutral"}>
                {COUPON_STATUS_LABEL[c.status]}
              </Badge>
              {c.listed ? <Badge tone="gold" dot={false}>In Available offers</Badge> : null}
            </div>
            {c.description ? <p className="text-body-sm text-ink-soft">{c.description}</p> : null}
            <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-2 text-body-sm sm:grid-cols-2">
              <Fact label="Minimum order" value={c.minOrderAmount ? formatInr(c.minOrderAmount) : "None"} />
              <Fact label="Maximum order" value={c.maxOrderAmount ? formatInr(c.maxOrderAmount) : "None"} />
              <Fact label="Starts" value={c.validFrom ? formatIstDateTime(c.validFrom) : "Already running"} />
              <Fact label="Expires" value={c.validUntil ? formatIstDateTime(c.validUntil) : "No end date"} />
              <Fact label="Uses" value={usageLabel(c)} />
              <Fact label="Per customer" value={c.usageLimitPerCustomer === null ? "No limit" : String(c.usageLimitPerCustomer)} />
              <Fact label="Orders" value={PICKUP_LABEL[c.fulfilmentScope]} />
              <Fact label="Dishes" value={c.includeCategoryIds.length + c.includeItemIds.length > 0
                ? `${c.includeCategoryIds.length} ${c.includeCategoryIds.length === 1 ? "category" : "categories"}, ${c.includeItemIds.length} ${c.includeItemIds.length === 1 ? "dish" : "dishes"}`
                : "Entire menu"} />
              {c.excludeCategoryIds.length + c.excludeItemIds.length > 0 || c.excludeDiscountedItems ? (
                <Fact label="Excluded" value={[
                  c.excludeCategoryIds.length ? `${c.excludeCategoryIds.length} ${c.excludeCategoryIds.length === 1 ? "category" : "categories"}` : null,
                  c.excludeItemIds.length ? `${c.excludeItemIds.length} ${c.excludeItemIds.length === 1 ? "dish" : "dishes"}` : null,
                  c.excludeDiscountedItems ? "dishes already on offer" : null,
                ].filter(Boolean).join(", ")} />
              ) : null}
              {c.minItemQuantity ? <Fact label="Minimum items" value={String(c.minItemQuantity)} /> : null}
            </dl>
            {c.internalNotes ? (
              <p className="rounded-md bg-cream px-4 py-3 text-body-sm text-ink-soft"><span className="font-semibold text-ink">Internal notes: </span>{c.internalNotes}</p>
            ) : null}
          </section>

          <section aria-labelledby="coupon-analytics" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h3 id="coupon-analytics" className="text-h4 font-semibold text-ink">Performance</h3>
              <p className="text-caption text-muted">{ranged ? "For the dates chosen below." : "Since the coupon was created."} Cancelled and rejected orders are not counted.</p>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
              <Input label="From" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
              <Input label="To" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Tile label="Times redeemed" value={String(a.redemptions)} />
              <Tile label="Unique customers" value={String(a.uniqueCustomers)} />
              <Tile label="Discount given" value={formatInr(a.discountGiven) ?? "–"} />
              <Tile label="Order value" value={formatInr(a.orderValue) ?? "–"} />
              <Tile label="Average order" value={a.averageOrderValue ? formatInr(a.averageOrderValue) ?? "–" : "–"} />
              <Tile label="Reversed" value={String(a.reversed)} />
            </dl>
            <p className="text-caption text-muted">Conversion rate is not shown: carts are not recorded, so there is nothing to compare redemptions with.</p>
          </section>

          <section aria-labelledby="coupon-history" className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id="coupon-history" className="text-h4 font-semibold text-ink">Redemption history</h3>
              <Button size="sm" variant="outline" disabled={shown.redemptions.length === 0} onClick={exportCsv}>Export CSV</Button>
            </div>
            {shown.redemptions.length === 0 ? (
              <p className="rounded-md border border-dashed border-line px-4 py-6 text-center text-body-sm text-muted">
                {ranged ? "No orders used this coupon in these dates." : "No order has used this coupon yet."}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full min-w-[520px] text-left text-body-sm">
                  <caption className="sr-only">Orders that used {c.code}</caption>
                  <thead className="bg-cream text-caption text-ink-soft">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-semibold">Order</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Customer</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Date</th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">Discount</th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">Order</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.redemptions.map((r) => (
                      <tr key={r.orderNumber} className="border-t border-line">
                        <td className="px-3 py-2 font-semibold tabular-nums text-ink">#{r.orderNumber}</td>
                        <td className="px-3 py-2">
                          <span className="block text-ink">{r.customerName}</span>
                          {r.customerPhone ? <span className="block text-caption text-muted tabular-nums">{r.customerPhone}</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-ink-soft">{formatIstDateTime(r.redeemedAt)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-ink">{formatInr(r.discountAmount)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-ink">{formatInr(r.orderTotal)}</td>
                        <td className="px-3 py-2">
                          <Badge tone={r.status === "APPLIED" ? "success" : "neutral"}>{r.status === "APPLIED" ? "Redeemed" : "Reversed"}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {shown.redemptions.length >= 500 ? <p className="text-caption text-muted">Showing the latest 500. Narrow the dates to see earlier ones.</p> : null}
          </section>
        </div>
      )}
    </Drawer>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/70 py-1.5">
      <dt className="shrink-0 text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right font-semibold text-ink">{value}</dd>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-line bg-warm-white px-4 py-3">
      <dt className="text-caption text-ink-soft">{label}</dt>
      <dd className="money text-h4 text-ink lining-nums">{value}</dd>
    </div>
  );
}
