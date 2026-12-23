"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AdminPanel, StatCard } from "@/components/admin/AdminParts";
import { BarChart, ShareList } from "@/components/admin/Charts";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { AlertIcon, BuildingIcon, CalendarIcon, ChartIcon, ReceiptIcon, TagIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import {
  adminReportApi, METHOD_LABEL, PICKUP_LABEL,
  type Breakdown, type DishSales, type ExportKind, type ReportQuery, type ReportRange, type Reports,
} from "@/lib/admin-reports";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { statusInfo } from "@/lib/status";

const RANGES: { key: ReportRange; label: string }[] = [
  { key: "TODAY", label: "Today" },
  { key: "YESTERDAY", label: "Yesterday" },
  { key: "LAST_7_DAYS", label: "Last 7 days" },
  { key: "LAST_30_DAYS", label: "Last 30 days" },
  { key: "CUSTOM", label: "Custom" },
];

const SECTIONS = [
  { key: "sales", label: "Sales" },
  { key: "orders", label: "Orders" },
  { key: "menu", label: "Menu" },
  { key: "bookings", label: "Table bookings" },
  { key: "hall", label: "Party hall" },
  { key: "payments", label: "Payments" },
] as const;
type SectionKey = (typeof SECTIONS)[number]["key"];

/** A calendar date ("2026-10-05") shown in India time without shifting the day. */
const day = (isoDate: string, style: "medium" | "short" = "medium") => formatDate(`${isoDate}T12:00:00+05:30`, style);
const shortDay = (isoDate: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${isoDate}T12:00:00+05:30`));
const inr = (amount: string | null | undefined) => formatInr(amount) ?? "—";
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/**
 * Reports (approved design "Admin – Reports": date ranges, revenue, orders, average order value,
 * chart, top items, pickup split), extended with the order, menu, booking, party hall and payment
 * reports. Every figure comes from the API for the chosen period; nothing is estimated in the browser
 * and a failed request shows an error, never zeros. Each section says how its figures are defined.
 */
export function ReportsBoard() {
  const toast = useToast();
  const [query, setQuery] = useState<ReportQuery>({ range: "TODAY" });
  const [customOpen, setCustomOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const [data, setData] = useState<Reports | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<SectionKey>("sales");
  const [exporting, setExporting] = useState<ExportKind | null>(null);

  const request = useRef(0);
  const load = useCallback(() => {
    const id = ++request.current;
    setLoading(true);
    adminReportApi.reports(query).then(
      (r) => { if (id === request.current) { setData(r); setError(null); setLoading(false); } },
      (e: ApiError) => { if (id === request.current) { setError(e.message); setLoading(false); } },
    );
  }, [query]);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);

  const chooseRange = (range: ReportRange) => {
    if (range === "CUSTOM") { setCustomOpen(true); return; }
    setCustomOpen(false);
    setCustomError(null);
    setQuery({ range });
  };

  function applyCustom() {
    const today = todayIso();
    if (!from || !to) { setCustomError("Choose both a start date and an end date."); return; }
    if (to < from) { setCustomError("The end date cannot be before the start date."); return; }
    if (to > today) { setCustomError("The end date cannot be in the future."); return; }
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > 366) { setCustomError("Choose a range of 366 days or less."); return; }
    setCustomError(null);
    setQuery({ range: "CUSTOM", from, to });
  }

  async function exportCsv(kind: ExportKind) {
    if (exporting || !data) return;
    setExporting(kind);
    try {
      await adminReportApi.exportCsv(kind, query, data.period);
      toast.show("Report exported. The download has started.", "success");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setExporting(null);
    }
  }

  const activeRange = customOpen ? "CUSTOM" : query.range;
  const period = data?.period;
  const periodText = period ? (period.from === period.to ? day(period.from) : `${day(period.from)} to ${day(period.to)}`) : null;
  const waiting = !data && !error;
  const exportButton = (kind: ExportKind) => (
    <Button size="sm" variant="outline" loading={exporting === kind} disabled={exporting !== null && exporting !== kind} onClick={() => void exportCsv(kind)}>
      Export CSV
    </Button>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Report period" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1.5">
          {RANGES.map((r) => <Chip key={r.key} selected={activeRange === r.key} onClick={() => chooseRange(r.key)}>{r.label}</Chip>)}
        </div>
        {customOpen ? (
          <form noValidate onSubmit={(e) => { e.preventDefault(); applyCustom(); }} className="flex flex-col gap-3 rounded-lg border border-line bg-white p-4">
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Input label="From" type="date" required value={from} max={todayIso()} onChange={(e) => setFrom(e.target.value)} />
              <Input label="To" type="date" required value={to} max={todayIso()} onChange={(e) => setTo(e.target.value)} />
              <Button type="submit" variant="secondary">Show report</Button>
            </div>
            {customError ? <FormError message={customError} /> : null}
          </form>
        ) : null}
        <p className="text-body-sm text-ink-soft" aria-live="polite">
          {periodText ? <>Showing <span className="font-semibold text-ink">{periodText}</span> · {period!.days} {period!.days === 1 ? "day" : "days"} · India time</>
            : error ? "The reports could not be loaded." : "Loading reports…"}
        </p>
      </div>

      {error && !data ? (
        <EmptyState icon={<AlertIcon />} title="Reports could not be loaded" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />
      ) : (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && data ? "opacity-60" : "")} aria-busy={loading || undefined}>
          {error ? <p role="alert" className="rounded-md bg-error-bg px-4 py-3 text-body-sm text-ink">{error}</p> : null}

          <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
            <StatCard icon={ChartIcon} label="Revenue" loading={waiting} value={data ? inr(data.sales.netCollected) : null} meta={data ? "Money received, less refunds" : undefined} />
            <StatCard icon={ReceiptIcon} label="Orders" loading={waiting} value={data ? data.sales.orders : null}
              meta={data ? `${data.sales.billedOrders} billed` : undefined} />
            <StatCard icon={TagIcon} label="Avg. order value" loading={waiting} value={data ? (data.sales.averageOrderValue ? inr(data.sales.averageOrderValue) : <span className="text-grey">—</span>) : null}
              meta={data ? (data.sales.averageOrderValue ? "Net sales per billed order" : "No billed orders") : undefined} />
            <StatCard icon={CalendarIcon} label="Table bookings" loading={waiting} value={data ? data.tableBookings.bookings : null}
              meta={data ? `${data.tableBookings.guests} guests expected` : undefined} />
            <StatCard icon={BuildingIcon} label="Party hall confirmed" loading={waiting} value={data ? data.partyHall.confirmed + data.partyHall.completed : null}
              meta={data ? `${data.partyHall.enquiries} ${data.partyHall.enquiries === 1 ? "enquiry" : "enquiries"} received` : undefined}
              className="col-span-2 md:col-span-1" />
          </section>

          <AdminPanel title="Money received per day" bodyClassName="px-5 pb-5">
            {data ? (
              <BarChart caption={`Money received for food orders per day, ${periodText}`} valueHeader="Collected"
                empty="No money was received for food orders in this period."
                data={data.sales.daily.map((d) => ({ label: shortDay(d.date), longLabel: day(d.date), value: Number(d.collected), display: inr(d.collected) }))} />
            ) : <Skeleton className="h-56" />}
            <p className="mt-3 text-caption text-muted">Payments captured each day for food orders, before refunds. Real figures from the payment records.</p>
          </AdminPanel>

          <div role="group" aria-label="Report" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1.5">
            {SECTIONS.filter((s) => s.key !== "payments" || data?.payments).map((s) => (
              <Chip key={s.key} selected={section === s.key} onClick={() => setSection(s.key)}>{s.label}</Chip>
            ))}
          </div>

          {!data ? <Skeleton className="h-72" /> : (
            <>
              {section === "sales" ? (
                <ReportCard title="Sales report" action={exportButton("SALES")}
                  note="Net sales is what billed orders came to. Collected is money actually received in the period; refunds are counted on the day they completed. An unpaid, failed or pending payment is never revenue.">
                  <Figures rows={[
                    ["Orders placed", data.sales.orders],
                    ["Billed orders (not cancelled or rejected)", data.sales.billedOrders],
                    ["Gross sales (items, GST and packaging)", inr(data.sales.grossSales)],
                    ["Discounts", inr(data.sales.discounts)],
                    ["Net sales", inr(data.sales.netSales)],
                    ["Collected", inr(data.sales.collected)],
                    ["Refunds", inr(data.sales.refunds)],
                    ["Net collected", inr(data.sales.netCollected)],
                    ["Average order value", data.sales.averageOrderValue ? inr(data.sales.averageOrderValue) : "—"],
                  ]} strong={["Net sales", "Net collected"]} />
                  <div className="grid gap-6 md:grid-cols-2">
                    <Block title="Pickup split">
                      <ShareList label="Billed orders by pickup type" empty="No billed orders in this period."
                        rows={shares(data.sales.byOrderType, PICKUP_LABEL, (b) => `${b.count} ${b.count === 1 ? "order" : "orders"}`, (b) => b.count)} />
                      <p className="mt-3 text-caption text-muted">Delivery is not available.</p>
                    </Block>
                    <Block title="Payment methods">
                      <ShareList label="Money received by payment method" empty="No money was received in this period."
                        rows={shares(data.sales.byPaymentMethod, METHOD_LABEL, (b) => inr(b.amount), (b) => Number(b.amount), (b) => `${b.count} ${b.count === 1 ? "payment" : "payments"}`)} />
                    </Block>
                  </div>
                </ReportCard>
              ) : null}

              {section === "orders" ? (
                <ReportCard title="Order report" action={exportButton("ORDERS")}
                  note="Orders are counted on the day they were placed. A checkout that was never paid is not an order. Popular dishes come from billed orders only.">
                  <Figures rows={[
                    ["Orders placed", data.orders.orders],
                    ["Completed (handed over)", data.orders.completed],
                    ["In progress", data.orders.inProgress],
                    ["Cancelled", data.orders.cancelled],
                    ["Rejected", data.orders.rejected],
                    ["Average order value", data.orders.averageOrderValue ? inr(data.orders.averageOrderValue) : "—"],
                  ]} />
                  <div className="grid gap-6 md:grid-cols-2">
                    <Block title="Orders by status">
                      <ShareList label="Orders by status" empty="No orders in this period."
                        rows={data.orders.byStatus.map((s) => ({ key: s.status, label: statusInfo("order", s.status).label, value: s.count, display: String(s.count) }))} />
                    </Block>
                    <Block title="Orders by pickup type">
                      <ShareList label="Orders by pickup type" empty="No orders in this period."
                        rows={shares(data.orders.byPickupType, PICKUP_LABEL, (b) => String(b.count), (b) => b.count)} />
                    </Block>
                  </div>
                  <Block title="Top items">
                    <DishTable dishes={data.orders.popularDishes} empty="No dishes were sold in this period." />
                  </Block>
                </ReportCard>
              ) : null}

              {section === "menu" ? (
                <ReportCard title="Menu report" action={exportButton("MENU")}
                  note="Quantities and sales come from the items on billed orders. A renamed dish is shown once, under its current name.">
                  <Figures rows={[["Items sold", data.menu.itemsSold], ["Dishes with no sales", data.menu.noSalesTotal]]} />
                  <Block title="Best-selling dishes"><DishTable dishes={data.menu.bestSellers} empty="No dishes were sold in this period." /></Block>
                  <Block title="Sales by category">
                    <ShareList label="Sales by category" empty="No sales in this period."
                      rows={data.menu.byCategory.map((c) => ({ key: c.key, label: c.key, value: Number(c.amount), display: inr(c.amount), note: `${c.count} sold` }))} />
                  </Block>
                  <Block title={`Dishes with no sales in this period${data.menu.noSalesTotal > data.menu.noSales.length ? ` (first ${data.menu.noSales.length} of ${data.menu.noSalesTotal})` : ""}`}>
                    {data.menu.noSales.length === 0 ? <p className="text-body-sm text-ink-soft">Every dish on the menu was sold at least once, or the menu is empty.</p> : (
                      <ul className="grid gap-x-6 gap-y-1.5 text-body-sm sm:grid-cols-2">
                        {data.menu.noSales.map((d, i) => (
                          <li key={`${d.name}-${i}`} className="flex flex-wrap items-center gap-2 text-ink">
                            {d.name}<span className="text-muted">· {d.category}</span>
                            {!d.available ? <Badge tone="neutral" dot={false}>Unavailable</Badge> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Block>
                </ReportCard>
              ) : null}

              {section === "bookings" ? (
                <ReportCard title="Table booking report" action={exportButton("TABLE_BOOKINGS")}
                  note="Bookings are counted on the day of the booking. Guests expected counts confirmed, seated and completed bookings; a booking awaiting approval is not confirmed, and cancelled, declined and no-show bookings bring no guests.">
                  <Figures rows={[
                    ["Bookings", data.tableBookings.bookings],
                    ["Awaiting approval", data.tableBookings.pendingApproval],
                    ["Confirmed", data.tableBookings.confirmed],
                    ["Seated", data.tableBookings.seated],
                    ["Completed", data.tableBookings.completed],
                    ["Cancelled", data.tableBookings.cancelled],
                    ["Declined", data.tableBookings.declined],
                    ["No-shows", data.tableBookings.noShow],
                    ["Guests expected", data.tableBookings.guests],
                    ["Guests served", data.tableBookings.guestsServed],
                  ]} />
                  <Block title="Guests per day">
                    <BarChart caption={`Guests on confirmed, seated and completed bookings per day, ${periodText}`} valueHeader="Guests"
                      empty="No confirmed table bookings in this period."
                      data={data.tableBookings.daily.map((d) => ({ label: shortDay(d.date), longLabel: day(d.date), value: d.guests, display: `${d.guests} ${d.guests === 1 ? "guest" : "guests"}` }))} />
                  </Block>
                </ReportCard>
              ) : null}

              {section === "hall" ? (
                <ReportCard title="Party hall report" action={exportButton("PARTY_HALL")}
                  note="Enquiries are counted on the day they were received. Received is party hall money taken in the period, less refunds. Outstanding is the quoted amount not yet received on confirmed events, as it stands now.">
                  <Figures rows={[
                    ["Enquiries received", data.partyHall.enquiries],
                    ["New", data.partyHall.newEnquiries],
                    ["Quotations sent", data.partyHall.quotationsSent],
                    ["Dates held", data.partyHall.datesHeld],
                    ["Confirmed", data.partyHall.confirmed],
                    ["Completed", data.partyHall.completed],
                    ["Lost", data.partyHall.lost],
                    ["Received in this period", inr(data.partyHall.received)],
                    [`Outstanding on confirmed events (${data.partyHall.outstandingEvents})`, inr(data.partyHall.outstanding)],
                  ]} />
                </ReportCard>
              ) : null}

              {section === "payments" && data.payments ? (
                <ReportCard title="Payment report" action={exportButton("PAYMENTS")}
                  note="Successful payments are those whose money was received in the period, across food orders and the party hall. Refunds are completed refunds; a pending or failed refund has moved no money.">
                  <Figures rows={[
                    ["Successful payments", data.payments.successful],
                    ["Amount received", inr(data.payments.successfulAmount)],
                    ["Failed payments", data.payments.failed],
                    ["Payments still pending", data.payments.pending],
                    ["Refunds completed", data.payments.refunds],
                    ["Amount refunded", inr(data.payments.refundAmount)],
                    ["Refunds in progress (now)", data.payments.refundsPending],
                    ["Refunds that failed", data.payments.refundsFailed],
                  ]} />
                  <Block title="Payment methods">
                    <ShareList label="Money received by payment method" empty="No money was received in this period."
                      rows={shares(data.payments.byMethod, METHOD_LABEL, (b) => inr(b.amount), (b) => Number(b.amount), (b) => `${b.count} ${b.count === 1 ? "payment" : "payments"}`)} />
                  </Block>
                  <Block title="Reconciliation">
                    {data.payments.reconciliation.lastRunAt ? (
                      <Figures rows={[
                        ["Last check", `${formatDate(data.payments.reconciliation.lastRunAt)} · ${formatTime(data.payments.reconciliation.lastRunAt)}`],
                        ["Issues found by the last check", data.payments.reconciliation.lastRunIssues ?? 0],
                        ["Payment provider reached", data.payments.reconciliation.providerReachable ? "Yes" : "No"],
                        ["Checks with issues in this period", data.payments.reconciliation.runsWithIssues],
                      ]} />
                    ) : <p className="text-body-sm text-ink-soft">No reconciliation check has run yet.</p>}
                  </Block>
                </ReportCard>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function shares(list: Breakdown[], labels: Record<string, string>, display: (b: Breakdown) => string, value: (b: Breakdown) => number, note?: (b: Breakdown) => string) {
  return list.map((b) => ({ key: b.key, label: labels[b.key] ?? b.key.replaceAll("_", " ").toLowerCase(), value: value(b), display: display(b), note: note?.(b) }));
}

function ReportCard({ title, note, action, children }: { title: string; note: string; action: ReactNode; children: ReactNode }) {
  const id = `${title.replace(/\W+/g, "-").toLowerCase()}-title`;
  return (
    <section aria-labelledby={id} className="rounded-lg border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h2 id={id} className="text-h4 font-semibold text-ink">{title}</h2>
        {action}
      </div>
      <div className="flex flex-col gap-6 border-t border-line px-5 py-5">
        {children}
        <p className="rounded-md bg-cream px-4 py-3 text-caption text-ink-soft"><span className="font-semibold text-ink">How this is counted: </span>{note}</p>
      </div>
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-label font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

function Figures({ rows, strong = [] }: { rows: [string, ReactNode][]; strong?: string[] }) {
  return (
    <dl className="grid gap-x-10 gap-y-2 sm:grid-cols-2">
      {rows.map(([term, value]) => (
        <div key={term} className="flex items-baseline justify-between gap-4 border-b border-line/70 py-1.5 text-body-sm">
          <dt className="text-ink-soft">{term}</dt>
          <dd className={cn("text-ink tabular-nums", strong.includes(term) ? "text-body font-bold" : "font-semibold")}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function DishTable({ dishes, empty }: { dishes: DishSales[]; empty: string }) {
  if (dishes.length === 0) return <p className="text-body-sm text-ink-soft">{empty}</p>;
  return (
    <ol className="flex flex-col">
      {dishes.map((d, i) => (
        <li key={`${d.name}-${i}`} className="flex items-center gap-3 border-b border-line/70 py-2 text-body-sm last:border-b-0">
          <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-green-soft text-caption font-semibold text-brand-green-deep">{i + 1}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-semibold text-ink">{d.name}</span>
            <span className="text-caption text-muted">{d.category}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block font-semibold text-ink tabular-nums">{d.quantity} sold</span>
            <span className="block text-caption text-muted tabular-nums">{inr(d.sales)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
