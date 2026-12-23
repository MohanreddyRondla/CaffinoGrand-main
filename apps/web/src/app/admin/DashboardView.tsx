"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AdminPanel, PanelEmpty, StatCard } from "@/components/admin/AdminParts";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { BuildingIcon, CalendarIcon, ChartIcon, ReceiptIcon } from "@/components/ui/icons";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { adminReportApi, PICKUP_LABEL, type Dashboard } from "@/lib/admin-reports";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { eventLabel } from "@/lib/party-hall";
import { hasPermission, type Permission } from "@/lib/permissions";
import { useOrderUpdates } from "@/lib/realtime";

/** How often the overview re-reads its figures when nothing else triggers it. */
const REFRESH_MS = 60_000;

const rupees = (n: number) => formatInr(n) ?? "";

/**
 * Admin overview connected to real data (Phase 10). One request loads today's figures and the three
 * short lists; the API computes everything for the restaurant's business day and returns only the
 * sections this staff member may see.
 *
 * - While loading, the cards show skeletons. If the request fails, the page says so and offers a retry:
 *   a failure is never shown as zero. If a later refresh fails, the last real figures stay on screen
 *   with a note of when they were read.
 * - It refreshes every minute, when the tab becomes visible again, and straight away when the orders
 *   channel reports a change (for staff who may see orders).
 * - A figure this staff member has no permission for is not shown at all.
 */
export function DashboardView({ staff }: { staff: StaffProfile }) {
  const may = (p: Permission) => hasPermission(staff.permissions, p);
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const request = useRef(0);
  const load = useCallback(() => {
    const id = ++request.current;
    adminReportApi.dashboard().then(
      (d) => { if (id === request.current) { setData(d); setError(null); setLoading(false); } },
      (e: ApiError) => { if (id === request.current) { setError(e.message); setLoading(false); } },
    );
  }, []);

  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);
  // Order changes arrive over the existing orders channel; the same hook also polls and refreshes when the tab is shown again.
  useOrderUpdates(load, load, { enabled: may("orders.view"), pollMs: REFRESH_MS });
  useEffect(() => {
    if (may("orders.view")) return; // the hook above already polls
    const id = window.setInterval(load, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const failed = !!error && !data;
  const waiting = loading && !data;
  const cardMeta = (text: ReactNode) => (failed ? "Could not load" : data ? text : undefined);

  return (
    <div className="flex flex-col gap-5 lg:gap-6">
      {failed ? (
        <Alert tone="error" role="alert" title="Today's figures could not be loaded" className="stagger motion-safe:animate-rise-in"
          action={<Button size="sm" variant="outline" onClick={() => { setLoading(true); load(); }}>Try again</Button>}>
          {error} Nothing is shown rather than a figure that might be wrong.
        </Alert>
      ) : error && data ? (
        <Alert tone="warning" role="status" action={<Button size="sm" variant="outline" onClick={load}>Refresh</Button>}>
          The figures could not be refreshed. Showing what was read at {formatTime(data.generatedAt)}.
        </Alert>
      ) : null}

      <section aria-label="Today at a glance" aria-busy={waiting || undefined} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {may("orders.view") ? (
          <StatCard icon={ReceiptIcon} label="Today's orders" loading={waiting} value={data?.ordersToday ?? null} stagger={1}
            meta={cardMeta(`${data?.activeOrders ?? 0} in progress now`)} href="/admin/orders" linkLabel="open the orders board" />
        ) : null}
        {may("payments.view") ? (
          <StatCard icon={ChartIcon} label="Revenue today" loading={waiting} stagger={2}
            value={data?.revenueToday != null ? Number(data.revenueToday) : null} format={rupees}
            meta={cardMeta(data && Number(data.refundedToday) > 0
              ? `Received ${formatInr(data.collectedToday)}, refunded ${formatInr(data.refundedToday)}` : "Money received, less refunds")}
            href="/admin/payments" linkLabel="open payments" />
        ) : null}
        {may("table_bookings.view") ? (
          <StatCard icon={CalendarIcon} label="Table bookings today" loading={waiting} value={data?.tableBookingsToday ?? null} stagger={3}
            meta={cardMeta(`${data?.guestsToday ?? 0} guests · ${data?.bookingsAwaitingApproval ?? 0} awaiting approval`)}
            href="/admin/bookings" linkLabel="open table bookings" />
        ) : null}
        {may("party_hall.view") ? (
          <StatCard icon={BuildingIcon} label="Open party enquiries" loading={waiting} value={data?.openHallEnquiries ?? null} stagger={4}
            meta={cardMeta("New, quoted or holding a date")} href="/admin/party-hall" linkLabel="open the party hall" />
        ) : null}
      </section>

      <div className="grid gap-5 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
        {may("orders.view") ? (
          <AdminPanel title="Live orders" stagger={5} action={data?.liveOrders?.length ? { label: "View all", href: "/admin/orders" } : undefined}>
            <PanelBody waiting={waiting} failed={failed}>
              {data?.liveOrders?.length ? (
                <ul className="divide-y divide-line border-t border-line">
                  {data.liveOrders.map((o) => (
                    <li key={o.orderNumber} className="flex flex-col gap-1 px-5 py-3 text-body-sm">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex flex-wrap items-center gap-2">
                          <Link href="/admin/orders" className="font-semibold text-ink hover:underline">Order #{o.orderNumber}</Link>
                          <StatusBadge kind="order" status={o.status} />
                        </span>
                        <span className="font-semibold text-ink tabular-nums">{formatInr(o.total)}</span>
                      </span>
                      <span className="text-caption text-muted">
                        {formatTime(o.placedAt)} · {PICKUP_LABEL[o.fulfilmentType] ?? o.fulfilmentType} · {o.itemCount} {o.itemCount === 1 ? "item" : "items"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <PanelEmpty icon={<ReceiptIcon size={22} />} stagger={5} title="No orders in progress"
                  description="New pickup orders appear here and on the Orders board as soon as they are placed."
                  action={<ButtonLink href="/admin/orders" variant="outline" size="sm" arrow>Open orders</ButtonLink>} />
              )}
            </PanelBody>
          </AdminPanel>
        ) : null}

        {may("table_bookings.view") ? (
          <AdminPanel title="Today's bookings" stagger={5} action={data?.todaysBookings?.length ? { label: "View all", href: "/admin/bookings" } : undefined}>
            <PanelBody waiting={waiting} failed={failed}>
              {data?.todaysBookings?.length ? (
                <ul className="divide-y divide-line border-t border-line">
                  {data.todaysBookings.map((b) => (
                    <li key={b.bookingNumber} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-body-sm">
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold text-ink">{formatTime(b.startsAt)} · {b.partySize} {b.partySize === 1 ? "guest" : "guests"}</span>
                        <span className="truncate text-caption text-muted">{b.guestName} · #{b.bookingNumber}</span>
                      </span>
                      <StatusBadge kind="tableBooking" status={b.status} />
                    </li>
                  ))}
                </ul>
              ) : (
                <PanelEmpty icon={<CalendarIcon size={22} />} stagger={5} title="No bookings still to come today"
                  description="Bookings awaiting approval, confirmed or seated for today are listed here."
                  action={<ButtonLink href="/admin/bookings" variant="outline" size="sm" arrow>Open table bookings</ButtonLink>} />
              )}
            </PanelBody>
          </AdminPanel>
        ) : null}

        {may("party_hall.view") ? (
          <AdminPanel title="Party hall enquiries" stagger={5} className="md:col-span-2 xl:col-span-1"
            action={data?.hallEnquiries?.length ? { label: "View all", href: "/admin/party-hall" } : undefined}>
            <PanelBody waiting={waiting} failed={failed}>
              {data?.hallEnquiries?.length ? (
                <ul className="divide-y divide-line border-t border-line">
                  {data.hallEnquiries.map((h) => (
                    <li key={h.enquiryNumber} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-body-sm">
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold text-ink">Enquiry #{h.enquiryNumber} · {eventLabel(h.eventType)}</span>
                        <span className="text-caption text-muted">{formatDate(`${h.eventDate}T12:00:00+05:30`)} · {h.guestCount} guests</span>
                      </span>
                      <StatusBadge kind="partyHall" status={h.status} />
                    </li>
                  ))}
                </ul>
              ) : (
                <PanelEmpty icon={<BuildingIcon size={22} />} stagger={5} title="No open enquiries"
                  description="New enquiries, sent quotations and held dates are listed here."
                  action={<ButtonLink href="/admin/party-hall" variant="outline" size="sm" arrow>Open party hall</ButtonLink>} />
              )}
            </PanelBody>
          </AdminPanel>
        ) : null}
      </div>

      {data ? (
        <p className="text-caption text-muted">
          Figures for {formatDate(`${data.businessDate}T12:00:00+05:30`, "long")} (India time), read at {formatTime(data.generatedAt)}.
          Revenue is money received today, less refunds completed today; it is not the value of today&apos;s orders.
        </p>
      ) : null}
    </div>
  );
}

/** Panel content: skeleton rows while loading, a plain note when the figures failed to load, otherwise the list. */
function PanelBody({ waiting, failed, children }: { waiting: boolean; failed: boolean; children: ReactNode }) {
  if (waiting) {
    return <div className="flex flex-col gap-3 px-5 pb-5" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>;
  }
  if (failed) return <p className="px-5 pb-5 text-body-sm text-ink-soft">Not loaded. Use “Try again” above.</p>;
  return <>{children}</>;
}
