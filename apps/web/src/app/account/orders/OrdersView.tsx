"use client";

import Link from "next/link";
import { AccountCard } from "@/components/account/AccountContext";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { ReceiptIcon } from "@/components/ui/icons";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useApiQuery } from "@/hooks/useApiCall";
import { customerApi } from "@/lib/customer-api";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { paymentLabel } from "@/lib/orders";

const FULFILMENT: Record<string, string> = { SELF_PICKUP: "Self pickup", DRIVE_IN: "Drive-in pickup", DELIVERY: "Delivery" };

export default function OrdersPage() {
  const { data, error, loading, reload } = useApiQuery(customerApi.orders);
  return (
    <AccountCard title="My orders">
      {loading ? (
        <div className="flex flex-col gap-3" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-lg" />)}</div>
      ) : error ? (
        <EmptyState title="Orders could not be loaded" description={error.message} action={<Button variant="outline" onClick={() => void reload()}>Try again</Button>} />
      ) : data && data.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {data.map((o) => (
            <li key={o.orderNumber} className="flex flex-col gap-2 rounded-lg border border-line p-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/orders/${o.orderNumber}`} className="text-body font-semibold text-ink hover:text-brand-green hover:underline">Order #{o.orderNumber}</Link>
                  <StatusBadge kind="order" status={o.status} audience="customer" />
                </div>
                <p className="text-caption text-muted">
                  {formatDate(o.placedAt)} · {formatTime(o.placedAt)} · {FULFILMENT[o.fulfilmentType] ?? o.fulfilmentType}
                </p>
                <p className="text-body-sm text-ink-soft">
                  {o.itemsPreview.join(", ")}{o.itemCount > o.itemsPreview.length ? ` and more (${o.itemCount} items)` : ""}
                </p>
              </div>
              <div className="flex flex-col items-start gap-1 md:items-end">
                <span className="money text-price text-ink">{formatInr(o.totalAmount)}</span>
                <span className="text-caption text-muted">{paymentLabel(o.paymentMethod, o.paymentStatus)}</span>
                {o.status === "PENDING_PAYMENT" ? (
                  // Same as checkout: the tracking page opens Razorpay while the order can still be paid.
                  <ButtonLink href={`/orders/${o.orderNumber}?pay=1`} size="sm" arrow className="mt-1">Pay now</ButtonLink>
                ) : (
                  <ButtonLink href={`/orders/${o.orderNumber}`} variant="outline" size="sm" arrow className="mt-1">
                    {["PLACED", "ACCEPTED", "PREPARING", "READY"].includes(o.status) ? "Track order" : "View details"}
                  </ButtonLink>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<ReceiptIcon />} title="No orders yet" description="Your pickup orders will appear here." action={<ButtonLink href="/menu" arrow>Browse the menu</ButtonLink>} />
      )}
    </AccountCard>
  );
}
