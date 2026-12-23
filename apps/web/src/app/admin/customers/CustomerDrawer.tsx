"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { FormError } from "@/components/ui/FormError";
import { Drawer } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  adminCustomerApi,
  type CustomerDetail, type CustomerHallEnquiry, type CustomerOrder, type CustomerPayment, type CustomerTableBooking, type HistoryPage,
} from "@/lib/admin-customers";
import { ApiError } from "@/lib/api";
import { formatDate, formatIndianPhone, formatInr, formatTime } from "@/lib/format";
import { eventLabel } from "@/lib/party-hall";

type Tab = "orders" | "bookings" | "hall" | "payments";

const FULFILMENT: Record<string, string> = { SELF_PICKUP: "Self pickup", DRIVE_IN: "Drive-in", DELIVERY: "Delivery" };
const PAY_METHOD: Record<string, string> = {
  ONLINE: "Online", PAY_AT_PICKUP: "Pay at pickup", COD: "Cash on delivery",
  RAZORPAY: "Online", CASH: "Cash", UPI_AT_COUNTER: "UPI at counter", UPI_MANUAL: "UPI", BANK_TRANSFER: "Bank transfer", CARD_AT_COUNTER: "Card at counter",
};
const PAY_PURPOSE: Record<string, string> = { ORDER: "Order", PARTY_HALL_ADVANCE: "Hall advance", PARTY_HALL_BALANCE: "Hall balance", ADVANCE: "Hall advance", BALANCE: "Hall balance" };
const HALL_PAYMENT_STATUS: Record<string, { label: string; tone: "success" | "neutral" | "error" | "warning" }> = {
  RECEIVED: { label: "Received", tone: "success" }, PENDING: { label: "Pending", tone: "warning" }, FAILED: { label: "Failed", tone: "error" }, VOIDED: { label: "Voided", tone: "neutral" },
};
const ACCOUNT: Record<CustomerDetail["status"], { label: string; tone: "success" | "neutral" | "warning" }> = {
  ACTIVE: { label: "Active", tone: "success" }, DISABLED: { label: "Disabled", tone: "neutral" }, LOCKED: { label: "Locked", tone: "warning" },
};
const label = (map: Record<string, string>, key: string) => map[key] ?? key.replaceAll("_", " ").toLowerCase();
const dateTime = (iso: string) => `${formatDate(iso)} · ${formatTime(iso)}`;

/**
 * One customer for staff: profile, saved addresses and their own history (orders, table bookings,
 * party hall enquiries, payments). Read-only: nothing here changes the customer. Payment history is
 * shown only to staff who may view payments, and never includes card or provider details.
 */
export function CustomerDrawer({ customerId, canViewPayments, onClose }: { customerId: string | null; canViewPayments: boolean; onClose: () => void }) {
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("orders");

  useEffect(() => {
    if (!customerId) return;
    let cancelled = false;
    const start = window.setTimeout(() => {
      setDetail(null);
      setError(null);
      setTab("orders");
      adminCustomerApi.detail(customerId).then(
        (d) => { if (!cancelled) setDetail(d); },
        (e: ApiError) => { if (!cancelled) setError(e.message); },
      );
    }, 0);
    return () => { cancelled = true; window.clearTimeout(start); };
  }, [customerId]);

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "orders", label: "Orders", count: detail?.orders },
    { key: "bookings", label: "Table bookings", count: detail?.tableBookings },
    { key: "hall", label: "Party hall", count: detail?.hallEnquiries },
    ...(canViewPayments ? [{ key: "payments" as const, label: "Payments" }] : []),
  ];

  return (
    <Drawer open={!!customerId} onClose={onClose} title={detail?.name?.trim() || "Customer"} width={640}>
      {!customerId ? null /* closed: nothing is loading, so nothing is marked busy */ : error ? (
        <div className="pt-5"><FormError message={error} /></div>
      ) : !detail ? (
        <div className="flex flex-col gap-4 pt-5" aria-busy="true">
          <p className="sr-only" role="status">Loading the customer…</p>
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-cream" />)}
        </div>
      ) : (
        <div className="flex flex-col gap-6 pt-5">
          <section aria-labelledby="customer-profile" className="flex flex-col gap-4">
            <h3 id="customer-profile" className="sr-only">Profile</h3>
            <div className="flex flex-wrap items-center gap-2">
              <a href={`tel:${detail.phone}`} className="text-body-lg font-semibold text-ink tabular-nums hover:underline">{formatIndianPhone(detail.phone)}</a>
              {detail.phoneVerifiedAt ? <Badge tone="success">Verified by OTP</Badge> : <Badge tone="neutral">Not verified</Badge>}
              <Badge tone={ACCOUNT[detail.status].tone}>{ACCOUNT[detail.status].label}</Badge>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-body-sm sm:grid-cols-3">
              <Fact term="Customer since">{formatDate(detail.registeredAt)}</Fact>
              <Fact term="Last sign-in">{detail.lastSignInAt ? dateTime(detail.lastSignInAt) : "—"}</Fact>
              <Fact term="Last activity">{detail.lastActivityAt ? dateTime(detail.lastActivityAt) : "—"}</Fact>
              <Fact term="Orders">{detail.orders}</Fact>
              <Fact term="Total spent on orders">{formatInr(detail.totalSpent) ?? "—"}</Fact>
              <Fact term="Email">{detail.email ?? "—"}</Fact>
              {detail.vehicleNumber ? <Fact term="Vehicle">{detail.vehicleNumber}{detail.vehicleDescription ? ` · ${detail.vehicleDescription}` : ""}</Fact> : null}
            </dl>
          </section>

          <section aria-labelledby="customer-addresses" className="flex flex-col gap-2 border-t border-line pt-5">
            <h3 id="customer-addresses" className="text-label font-semibold text-ink">Saved addresses</h3>
            {detail.addresses.length === 0 ? <p className="text-body-sm text-ink-soft">No saved addresses.</p> : (
              <ul className="flex flex-col gap-2">
                {detail.addresses.map((a, i) => (
                  <li key={i} className="rounded-lg border border-line p-3 text-body-sm text-ink">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {a.label ?? "Address"}{a.isDefault ? <Badge tone="green" dot={false}>Default</Badge> : null}
                    </span>
                    <span className="block text-ink-soft">
                      {[a.line1, a.line2, a.landmark, a.city, a.state, a.postalCode].filter(Boolean).join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="customer-history" className="flex flex-col gap-3 border-t border-line pt-5">
            <h3 id="customer-history" className="text-label font-semibold text-ink">History</h3>
            <div role="group" aria-label="History to show" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1.5">
              {tabs.map((t) => <Chip key={t.key} selected={tab === t.key} onClick={() => setTab(t.key)} count={t.count}>{t.label}</Chip>)}
            </div>
            {tab === "orders" ? (
              <History<CustomerOrder> key={`o-${customerId}`} load={(p) => adminCustomerApi.orders(customerId, p)} empty="No orders yet."
                row={(o) => (
                  <>
                    <Line title={`Order #${o.orderNumber}`} badge={<StatusBadge kind="order" status={o.status} />} amount={formatInr(o.total)} />
                    <Meta>{dateTime(o.placedAt)} · {label(FULFILMENT, o.fulfilmentType)} · {label(PAY_METHOD, o.paymentMethod)}</Meta>
                    <span className="mt-1"><StatusBadge kind="payment" status={o.paymentStatus} /></span>
                  </>
                )} rowKey={(o) => String(o.orderNumber)} />
            ) : tab === "bookings" ? (
              <History<CustomerTableBooking> key={`b-${customerId}`} load={(p) => adminCustomerApi.tableBookings(customerId, p)} empty="No table bookings yet."
                row={(b) => (
                  <>
                    <Line title={`Booking #${b.bookingNumber}`} badge={<StatusBadge kind="tableBooking" status={b.status} />} />
                    <Meta>{dateTime(b.startsAt)} · {b.partySize} {b.partySize === 1 ? "guest" : "guests"}</Meta>
                  </>
                )} rowKey={(b) => String(b.bookingNumber)} />
            ) : tab === "hall" ? (
              <History<CustomerHallEnquiry> key={`h-${customerId}`} load={(p) => adminCustomerApi.hallEnquiries(customerId, p)} empty="No party hall enquiries yet."
                row={(h) => (
                  <>
                    <Line title={`Enquiry #${h.enquiryNumber}`} badge={<StatusBadge kind="partyHall" status={h.status} />} amount={h.quotedAmount ? formatInr(h.quotedAmount) : null} />
                    <Meta>{eventLabel(h.eventType)} · {formatDate(`${h.eventDate}T12:00:00+05:30`)} · {h.guestCount} guests</Meta>
                    {h.advancePaid && Number(h.advancePaid) > 0 ? <Meta>Received so far: {formatInr(h.advancePaid)}</Meta> : null}
                  </>
                )} rowKey={(h) => String(h.enquiryNumber)} />
            ) : (
              <History<CustomerPayment> key={`p-${customerId}`} load={(p) => adminCustomerApi.payments(customerId, p)} empty="No payments yet."
                row={(p) => (
                  <>
                    <Line title={`${label(PAY_PURPOSE, p.purpose)} · ${p.kind === "ORDER" ? "Order" : "Enquiry"} #${p.reference}`}
                      badge={p.kind === "ORDER" ? <StatusBadge kind="paymentAttempt" status={p.status} />
                        : <Badge tone={HALL_PAYMENT_STATUS[p.status]?.tone ?? "neutral"}>{HALL_PAYMENT_STATUS[p.status]?.label ?? p.status}</Badge>}
                      amount={formatInr(p.amount)} />
                    <Meta>{dateTime(p.at)} · {label(PAY_METHOD, p.method)}</Meta>
                    {Number(p.refunded) > 0 ? <Meta>Refunded: {formatInr(p.refunded)}</Meta> : null}
                  </>
                )} rowKey={(p, i) => `${p.kind}-${p.reference}-${i}`} />
            )}
          </section>
        </div>
      )}
    </Drawer>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-caption text-muted">{term}</dt>
      <dd className="break-words text-ink">{children}</dd>
    </div>
  );
}

function Line({ title, badge, amount }: { title: string; badge: ReactNode; amount?: string | null }) {
  return (
    <span className="flex flex-wrap items-center justify-between gap-2">
      <span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{title}</span>{badge}</span>
      {amount ? <span className="font-semibold text-ink tabular-nums">{amount}</span> : null}
    </span>
  );
}

function Meta({ children }: { children: ReactNode }) {
  return <span className="text-caption text-muted">{children}</span>;
}

/** One paged history list (10 per page, loaded from the server). Errors are shown with a retry, never as "nothing". */
function History<T>({ load, row, rowKey, empty }: {
  load: (page: number) => Promise<HistoryPage<T>>; row: (item: T) => ReactNode; rowKey: (item: T, index: number) => string; empty: string;
}) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<HistoryPage<T> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // `load` is recreated on every parent render; the list is keyed by customer and tab, so it is stable in effect.
  const fetchPage = useCallback((p: number) => load(p), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    const start = window.setTimeout(() => {
      setError(null);
      fetchPage(page).then(
        (d) => { if (!cancelled) setData(d); },
        (e: ApiError) => { if (!cancelled) setError(e.message); },
      );
    }, 0);
    return () => { cancelled = true; window.clearTimeout(start); };
  }, [fetchPage, page, attempt]);

  if (error) {
    return (
      <div className="flex flex-col items-start gap-2">
        <FormError message={error} />
        <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </div>
    );
  }
  if (!data) return <div className="flex flex-col gap-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-cream" />)}</div>;
  if (data.total === 0) return <p className="text-body-sm text-ink-soft">{empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {data.rows.map((item, i) => (
          <li key={rowKey(item, i)} className="flex flex-col gap-0.5 rounded-lg border border-line p-3 text-body-sm">{row(item)}</li>
        ))}
      </ul>
      <Pagination page={data.page + 1} totalPages={data.totalPages} totalItems={data.total} pageSize={data.size} onPageChange={(p) => setPage(p - 1)} />
    </div>
  );
}
