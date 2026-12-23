"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ReasonDialog } from "@/components/ui/ReasonDialog";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Chip, RadioGroup, Toggle } from "@/components/ui/Choice";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Field";
import { AlertIcon, CarIcon, CheckCircleIcon, CheckIcon, ClockIcon, PhoneIcon, ReceiptIcon } from "@/components/ui/icons";
import { Drawer, Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { formatDate, formatIndianPhone, formatInr, formatTime } from "@/lib/format";
import { FULFILMENT_LABEL, kitchenApi, VEHICLE_LABEL, type BoardCard, type StaffOrder } from "@/lib/orders";
import { hasPermission } from "@/lib/permissions";
import { useOrderUpdates } from "@/lib/realtime";

type Column = {
  key: string; title: string; short: string; statuses: string[]; tone: "warning" | "info" | "success" | "neutral";
  empty: string; accent: string; dot: string; icon: ReactNode;
};
/* Status colours: New warm amber, Preparing blue, Ready green, Picked up neutral grey. */
const COLUMNS: Column[] = [
  { key: "new", title: "New", short: "New", statuses: ["PLACED"], tone: "warning", empty: "You're all caught up! No new orders right now.", accent: "border-l-warning", dot: "bg-warning", icon: <ReceiptIcon size={20} /> },
  { key: "preparing", title: "Preparing", short: "Preparing", statuses: ["ACCEPTED", "PREPARING"], tone: "info", empty: "Nothing in preparation at the moment.", accent: "border-l-info", dot: "bg-info", icon: <ClockIcon size={20} /> },
  { key: "ready", title: "Ready for pickup", short: "Ready", statuses: ["READY"], tone: "success", empty: "No orders waiting for pickup.", accent: "border-l-success", dot: "bg-success", icon: <CheckIcon size={20} /> },
  { key: "done", title: "Picked up", short: "Picked up", statuses: ["COMPLETED"], tone: "neutral", empty: "Completed orders will appear here.", accent: "border-l-line", dot: "bg-grey", icon: <CheckCircleIcon size={20} /> },
];
type Filter = "ALL" | "SELF_PICKUP" | "DRIVE_IN" | "SCHEDULED";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "ALL", label: "All" }, { key: "SELF_PICKUP", label: "Self pickup" }, { key: "DRIVE_IN", label: "Drive-in" }, { key: "SCHEDULED", label: "Scheduled" },
];
const matches = (o: BoardCard, f: Filter) => (f === "ALL" ? true : f === "SCHEDULED" ? !!o.scheduledFor : o.fulfilmentType === f);

/** How long a newly received order, and an order whose action just succeeded, stay highlighted. */
const FRESH_MS = 4000;
const CONFIRMED_MS = 1500;

/**
 * Orders board (Admin – Orders; Admin Orders – Mobile; Admin Order Detail – Mobile). Columns New →
 * Preparing → Ready for pickup → Picked up (today). Buttons appear only for actions the staff
 * member's permissions allow; the API enforces the same rules. Updates live over the WebSocket and
 * refreshes every 15 s as a fallback.
 */
export function OrdersBoard({ staff, onAcceptingChange }: { staff: StaffProfile; onAcceptingChange: (accepting: boolean) => void }) {
  const toast = useToast();
  const [orders, setOrders] = useState<BoardCard[] | null>(null);
  const [accepting, setAccepting] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [mobileColumn, setMobileColumn] = useState("new");
  const [openOrder, setOpenOrder] = useState<number | null>(null);
  const [dialog, setDialog] = useState<{ kind: "reject" | "collect" | "handover"; order: BoardCard | StaffOrder } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [detailVersion, setDetailVersion] = useState(0);
  // Order age is worked out from placedAt on this device and refreshed every 30 s (no animation).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(staff.permissions, p);

  // Brief highlights: orders that arrived after the board first loaded ("new"), and orders whose action the
  // server has just confirmed ("done"). Timers are cleared when the board unmounts.
  const known = useRef<Set<number> | null>(null);
  const timers = useRef<number[]>([]);
  const [highlight, setHighlight] = useState<Map<number, "new" | "done">>(() => new Map());
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const flash = useCallback((nums: number[], kind: "new" | "done", ms: number) => {
    setHighlight((m) => { const next = new Map(m); nums.forEach((n) => next.set(n, kind)); return next; });
    timers.current.push(window.setTimeout(() => setHighlight((m) => {
      const next = new Map(m); nums.forEach((n) => { if (next.get(n) === kind) next.delete(n); }); return next;
    }), ms));
  }, []);
  // Cards that mount after the first load (new orders, orders moving column, filter changes) enter with a
  // short rise; the first load enters by column instead.
  const [boardShown, setBoardShown] = useState(false);

  const load = useCallback(() => {
    kitchenApi.board().then(
      (b) => {
        if (known.current) {
          const added = b.orders.filter((o) => o.status === "PLACED" && !known.current!.has(o.orderNumber)).map((o) => o.orderNumber);
          if (added.length) flash(added, "new", FRESH_MS);
        }
        known.current = new Set(b.orders.map((o) => o.orderNumber));
        setOrders(b.orders);
        setAccepting(b.acceptingOrders);
        onAcceptingChange(b.acceptingOrders);
        setError(null);
      },
      (e: ApiError) => setError(e.message),
    );
  }, [onAcceptingChange, flash]);
  useEffect(() => {
    if (orders === null || boardShown) return;
    const id = requestAnimationFrame(() => setBoardShown(true));
    return () => cancelAnimationFrame(id);
  }, [orders, boardShown]);

  useEffect(load, [load]);
  useOrderUpdates(
    (u) => {
      if (u.kind === "CREATED") toast.show(`New order #${u.orderNumber}`, "info");
      if (u.kind === "ARRIVED") toast.show(`Customer arrived for order #${u.orderNumber}`, "info");
      load();
      setDetailVersion((v) => v + 1);
    },
    load,
    { pollMs: 15_000 },
  );

  const visible = useMemo(() => (orders ?? []).filter((o) => matches(o, filter)), [orders, filter]);
  const countIn = (c: Column) => visible.filter((o) => c.statuses.includes(o.status)).length;
  // Filter counts: every order on the board today (all four columns) that the filter would show.
  const countFor = (f: Filter) => (orders ?? []).filter((o) => matches(o, f)).length;
  const summary = orders ? COLUMNS.slice(0, 3).map((c) => `${countIn(c)} ${c.short.toLowerCase()}`).join(", ") : "Loading orders";

  // One action at a time per order: while it runs, every other button on that order's card is disabled too,
  // so a second tap cannot send a conflicting request. Success shows only after the server confirms.
  const busyOn = (n: number) => !!busy && busy.endsWith(`-${n}`);
  const run = async (key: string, action: () => Promise<StaffOrder>, done: (o: StaffOrder) => string) => {
    if (busy) return null;
    setBusy(key);
    try {
      const o = await action();
      toast.show(done(o));
      flash([o.orderNumber], "done", CONFIRMED_MS);
      load();
      setDetailVersion((v) => v + 1);
      return o;
    } catch (e) {
      toast.show((e as ApiError).message, "error");
      load();
      return null;
    } finally {
      setBusy(null);
    }
  };

  const actionsFor = (o: BoardCard | StaffOrder, size: "sm" | "md" = "md") => {
    const n = o.orderNumber;
    const unpaidCounter = o.paymentMethod === "PAY_AT_PICKUP" && o.paymentStatus !== "PAID";
    const buttons: ReactNode[] = [];
    if (o.status === "PLACED") {
      if (can("orders.reject")) buttons.push(<Button key="r" size={size} variant="outline" arrow disabled={busyOn(n)} onClick={() => setDialog({ kind: "reject", order: o })}>Reject</Button>);
      if (can("orders.accept")) buttons.push(<Button key="a" size={size} arrow disabled={busyOn(n)} loading={busy === `accept-${n}`} onClick={() => run(`accept-${n}`, () => kitchenApi.accept(n), () => `Order #${n} accepted.`)}>Accept</Button>);
    }
    if (o.status === "ACCEPTED" && can("orders.prepare")) {
      buttons.push(<Button key="p" size={size} fullWidth arrow disabled={busyOn(n)} loading={busy === `prep-${n}`} onClick={() => run(`prep-${n}`, () => kitchenApi.startPreparing(n), () => `Order #${n}: preparing.`)}>Start preparing</Button>);
    }
    if (o.status === "PREPARING" && can("orders.prepare")) {
      buttons.push(<Button key="m" size={size} fullWidth arrow disabled={busyOn(n)} loading={busy === `ready-${n}`} onClick={() => run(`ready-${n}`, () => kitchenApi.ready(n), () => `Order #${n} marked ready.`)}>Mark ready</Button>);
    }
    if (o.status === "READY") {
      if (unpaidCounter && can("orders.collect_payment")) {
        buttons.push(<Button key="c" size={size} variant="outline" fullWidth disabled={busyOn(n)} onClick={() => setDialog({ kind: "collect", order: o })}>Collect {formatInr("total" in o ? o.total : o.charges.total)}</Button>);
      }
      if (!unpaidCounter && can("orders.hand_over")) {
        buttons.push(<Button key="h" size={size} fullWidth arrow disabled={busyOn(n)} onClick={() => setDialog({ kind: "handover", order: o })}>Handed over</Button>);
      }
    }
    return buttons;
  };

  // Pausing and resuming both ask first (the target state is kept while the dialog is open).
  const [confirmAccepting, setConfirmAccepting] = useState<boolean | null>(null);
  const requestAccepting = (next: boolean) => setConfirmAccepting(next);
  const toggleAccepting = async (next: boolean) => {
    setConfirmAccepting(null);
    if (busy) return;
    setBusy("pause");
    try {
      const r = await kitchenApi.setAccepting(next);
      setAccepting(r.acceptingOrders);
      onAcceptingChange(r.acceptingOrders);
      toast.show(r.acceptingOrders ? "New orders resumed." : "New orders paused.");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setBusy(null);
    }
  };

  if (error && !orders) {
    return <EmptyState icon={<AlertIcon />} title="The orders board could not be loaded" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />;
  }

  return (
    <div className="flex flex-col gap-5 pb-20 md:pb-0">
      <p className="sr-only" role="status" aria-live="polite">{summary}</p>
      {accepting !== null ? (
        <OrderingStatus accepting={accepting} action={can("orders.pause") ? (
          <Button variant={accepting ? "outline" : "primary"} arrow loading={busy === "pause"} disabled={!!busy && busy !== "pause"}
            onClick={() => requestAccepting(!accepting)} className="hidden md:inline-flex">
            {accepting ? "Pause new orders" : "Resume new orders"}
          </Button>
        ) : null} />
      ) : null}

      <div className="flex flex-col gap-3">
        {/* Filters: a scrollable row on phones (the page itself never scrolls sideways). */}
        <div className="-mx-4 overflow-x-auto px-4 pt-1.5 pb-1.5 md:mx-0 md:overflow-visible md:px-0 md:pt-0 md:pb-0">
          <div className="flex w-max gap-2 md:w-auto md:flex-wrap" role="group" aria-label="Filter orders">
            {FILTERS.map((f) => (
              <Chip key={f.key} selected={filter === f.key} onClick={() => setFilter(f.key)} count={orders ? countFor(f.key) : undefined}>{f.label}</Chip>
            ))}
          </div>
        </div>
        <div className="flex gap-2 md:hidden" role="group" aria-label="Order columns">
          {COLUMNS.slice(0, 3).map((c) => (
            <Chip key={c.key} size="lg" selected={mobileColumn === c.key} onClick={() => setMobileColumn(c.key)} count={orders ? countIn(c) : undefined}>{c.short}</Chip>
          ))}
        </div>
      </div>
      {error && orders ? (
        <Alert tone="warning" role="alert" title="The board could not refresh"
          action={<Button size="sm" variant="outline" onClick={load}>Try again</Button>}>
          Showing the orders loaded last; it keeps retrying. {error}
        </Alert>
      ) : null}

      {/* Tablet: the three active columns side by side from 768px with Picked up as a row below; four columns
          from 1280px. Active columns scroll on their own so every column heading stays in view. */}
      <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-4">
        {COLUMNS.map((c, i) => {
          const items = visible.filter((o) => c.statuses.includes(o.status));
          const done = c.key === "done";
          return (
            <section key={c.key} aria-labelledby={`col-${c.key}`} aria-busy={orders === null || undefined}
              style={{ "--stagger": i } as CSSProperties}
              className={cn("stagger flex min-w-0 flex-col gap-3 rounded-xl bg-cream p-3 motion-safe:animate-rise-in", c.key !== mobileColumn && "hidden md:flex", done && "md:col-span-3 xl:col-span-1")}>
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 id={`col-${c.key}`} className="flex min-w-0 items-center gap-2 text-body-lg leading-normal font-semibold text-ink xl:text-[19px]">
                  <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", c.dot)} />
                  {c.title}
                </h2>
                <ColumnCount tone={c.tone} count={orders ? items.length : null} />
              </div>
              <div className={cn("flex flex-col gap-3",
                done ? "md:grid md:grid-cols-3 xl:flex xl:max-h-[calc(100dvh-15rem)] xl:overflow-y-auto"
                  : "md:max-h-[calc(100dvh-15rem)] md:overflow-y-auto")}>
                {orders === null ? (
                  [0, 1].map((k) => <Skeleton key={k} className="h-44 rounded-lg bg-white/70" />)
                ) : items.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line bg-white/50 px-4 py-6 text-center md:col-span-3">
                    <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-full bg-white text-ink-soft">{c.icon}</span>
                    <p className="max-w-60 text-body text-ink-soft">{c.empty}</p>
                  </div>
                ) : (
                  items.map((o) => (
                    <OrderCard key={o.orderNumber} order={o} accent={c.accent} now={now} onOpen={() => setOpenOrder(o.orderNumber)} actions={done ? [] : actionsFor(o)}
                      enter={boardShown} highlight={highlight.get(o.orderNumber) ?? null}
                      canCollect={can("orders.collect_payment")}
                      awaitingPayment={o.status === "READY" && o.paymentMethod === "PAY_AT_PICKUP" && o.paymentStatus !== "PAID" && !can("orders.collect_payment")} />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      {can("orders.pause") && accepting !== null ? (
        <div className="fixed inset-x-0 bottom-0 z-(--z-sticky) flex items-center justify-between border-t border-line bg-white px-4 py-3 md:hidden">
          <Toggle checked={accepting} onChange={(v) => requestAccepting(v)} label="Accepting orders" disabled={busy === "pause"} />
        </div>
      ) : null}

      <OrderDetailDrawer orderNumber={openOrder} version={detailVersion} onClose={() => setOpenOrder(null)} actionsFor={(o) => actionsFor(o, "md")} />

      <ReasonDialog open={dialog?.kind === "reject"} onCancel={() => setDialog(null)}
        title={dialog?.kind === "reject" ? `Reject order #${dialog.order.orderNumber}?` : "Reject order"}
        description="The customer sees the reason. This cannot be undone."
        placeholder="e.g. Item sold out" confirmLabel="Reject order" cancelLabel="Keep order"
        busy={!!busy?.startsWith("reject")}
        onConfirm={async (reason) => {
          const n = dialog!.order.orderNumber;
          if (await run(`reject-${n}`, () => kitchenApi.reject(n, reason), () => `Order #${n} rejected.`)) setDialog(null);
        }} />
      <ConfirmDialog open={confirmAccepting === false} title="Pause new online orders?"
        description="Customers won't be able to place new orders until you resume. Orders already placed still need to be completed."
        confirmLabel="Pause new orders" cancelLabel="Keep accepting" busy={busy === "pause"}
        onConfirm={() => void toggleAccepting(false)} onCancel={() => setConfirmAccepting(null)} />
      <ConfirmDialog open={confirmAccepting === true} title="Resume online orders?"
        description="Customers will be able to place new orders again straight away."
        confirmLabel="Resume new orders" cancelLabel="Stay paused" busy={busy === "pause"}
        onConfirm={() => void toggleAccepting(true)} onCancel={() => setConfirmAccepting(null)} />
      <CollectDialog order={dialog?.kind === "collect" ? dialog.order : null} onClose={() => setDialog(null)}
        onSubmit={async (method) => {
          const o = dialog!.order;
          const total = "total" in o ? o.total : o.charges.total;
          if (await run(`collect-${o.orderNumber}`, () => kitchenApi.collect(o.orderNumber, total, method), () => `${formatInr(total)} recorded for order #${o.orderNumber}.`)) setDialog(null);
        }} busy={!!busy?.startsWith("collect")} />
      <HandoverDialog order={dialog?.kind === "handover" ? dialog.order : null} onClose={() => setDialog(null)}
        onDone={(o) => {
          toast.show(`Order #${o.orderNumber} handed over.`);
          setDialog(null);
          load();
          setDetailVersion((v) => v + 1);
        }} />
    </div>
  );
}

/** "2× Masala Dosa" (the board preview format) → quantity and name; anything else is shown as given. */
function splitPreview(line: string): { qty: number | null; name: string } {
  const m = /^(\d+)\s*×\s*(.+)$/.exec(line);
  return m ? { qty: Number(m[1]), name: m[2] } : { qty: null, name: line };
}

/** Time since the order was placed, in words (from placedAt; nothing estimated). */
export function orderAge(placedAt: string, now: number): string {
  const mins = Math.max(0, Math.floor((now - new Date(placedAt).getTime()) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min ago`;
}

/** The next step for staff, in plain words (short: read at a glance during service). */
function nextStep(o: BoardCard, canCollect: boolean): string | null {
  const unpaidCounter = o.paymentMethod === "PAY_AT_PICKUP" && o.paymentStatus !== "PAID";
  switch (o.status) {
    case "PLACED": return "Review and accept this order";
    case "ACCEPTED": return "Start preparing when the kitchen begins";
    case "PREPARING": return "Mark as ready when preparation is complete";
    case "READY": return unpaidCounter ? (canCollect ? "Collect payment, then hand over" : null) : "Complete handover when the customer collects the order";
    case "COMPLETED": return "Order successfully handed over";
    default: return null;
  }
}

/**
 * Kitchen order card (3.18 at kitchen density): order number and status first, then the next step in
 * plain words, when it was placed and how long ago (neutral: no waiting-time targets exist), the items at
 * 18px with bold quantities, then pickup, payment and total, then the actions (48px). A coloured left
 * edge marks the column: New amber, Preparing blue, Ready green, Picked up grey.
 *
 * Motion (none with reduced motion): a card that appears after the board has loaded (a new order, an
 * order moving to another column, a filter change) rises in once. A newly received order keeps a gold
 * ring for a few seconds; an order whose action the server just confirmed gets a short green ring.
 */
function OrderCard({ order: o, accent, now, onOpen, actions, awaitingPayment, canCollect, enter, highlight }: {
  order: BoardCard; accent: string; now: number; onOpen: () => void; actions: ReactNode[]; awaitingPayment: boolean;
  canCollect: boolean; enter: boolean; highlight: "new" | "done" | null;
}) {
  // Decided once, when the card mounts: cards already on screen never re-run their entrance.
  const [entering] = useState(enter);
  const driveIn = o.fulfilmentType === "DRIVE_IN";
  const done = o.status === "COMPLETED";
  const lines = o.itemsPreview.map(splitPreview);
  const more = o.itemCount - lines.reduce((sum, l) => sum + (l.qty ?? 0), 0);
  const titleId = `order-${o.orderNumber}-title`;
  const hint = awaitingPayment ? null : nextStep(o, canCollect);
  return (
    <article aria-labelledby={titleId} data-testid={`order-card-${o.orderNumber}`} data-highlight={highlight ?? undefined}
      className={cn(
        "@container flex flex-col gap-3 rounded-lg border border-l-4 border-line bg-white p-4 shadow-sm transition-shadow duration-200 hover:shadow-md",
        accent,
        entering && "motion-safe:animate-rise-in",
        highlight === "new" && "ring-2 ring-brand-gold",
        highlight === "done" && "ring-2 ring-success/60",
      )}>
      <div className="flex items-start justify-between gap-2">
        <h3 id={titleId} className="min-w-0">
          <button type="button" onClick={onOpen}
            className="-mx-1 -my-2 inline-flex min-h-11 items-center rounded-sm px-1 text-left text-h4 font-bold text-ink tabular-nums hover:text-brand-green hover:underline">
            #{o.orderNumber}<span className="sr-only">, open order details</span>
          </button>
        </h3>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <StatusBadge kind="order" status={o.status} />
          {highlight === "new" ? <span className="text-caption font-semibold text-warning-ink">New order received</span> : null}
        </div>
      </div>
      {hint ? <p className="-mt-1 text-body-sm text-ink-soft">{hint}</p> : null}
      {done ? (
        <p className="text-body-sm text-ink-soft tabular-nums">
          {o.completedAt ? <>Picked up <time dateTime={o.completedAt}>{formatTime(o.completedAt)}</time></> : "Picked up"}
        </p>
      ) : (
      <p className="flex flex-wrap items-center gap-x-1.5 text-body-sm text-ink-soft tabular-nums">
        {o.placedAt ? (
          <>
            {/* Waiting time first, easy to scan; it updates every 30 s without animating. */}
            <span className="inline-flex items-center gap-1 font-semibold text-ink">
              <ClockIcon size={14} className="shrink-0 text-ink-soft" />
              <span>{orderAge(o.placedAt, now)}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Placed <time dateTime={o.placedAt}>{formatTime(o.placedAt)}</time></span>
            {o.estimatedReadyAt ? <><span aria-hidden="true">·</span><span>Ready by <time dateTime={o.estimatedReadyAt}>{formatTime(o.estimatedReadyAt)}</time></span></> : null}
          </>
        ) : null}
      </p>
      )}
      {o.scheduledFor ? <p className="text-body-sm font-semibold text-info">Scheduled for {formatTime(o.scheduledFor)}</p> : null}
      {driveIn && o.customerArrivedAt && !done ? (
        <p className="flex items-center gap-2 rounded-md bg-brand-gold-soft px-2.5 py-2 text-body-sm font-semibold text-ink">
          <CarIcon size={18} className="shrink-0 text-warning" /> Customer arrived{o.vehicleNumber ? ` · ${o.vehicleNumber}` : ""}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-line" aria-label={`Items, ${o.itemCount} in total`}>
        {lines.map((l, i) => (
          <li key={i} className={cn("flex gap-2 py-1.5 text-body-lg leading-snug first:pt-0", done ? "text-ink-soft" : "text-ink")}>
            {l.qty !== null ? <span className="min-w-9 shrink-0 font-bold tabular-nums">{l.qty}×</span> : null}
            <span className="min-w-0 break-words">{l.name}</span>
          </li>
        ))}
        {more > 0 ? <li className="py-1.5 text-body-sm font-semibold text-ink-soft">+ {more} more {more === 1 ? "item" : "items"}: open the order for the full list</li> : null}
      </ul>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <Badge tone={driveIn ? "gold" : "neutral"}>{driveIn ? "Drive-in" : "Self pickup"}</Badge>
        {o.paymentStatus === "PAID" ? <Badge tone="success">Paid</Badge> : o.paymentMethod === "PAY_AT_PICKUP" ? <Badge tone="neutral">Pay at pickup</Badge> : null}
        <span className="money ml-auto text-body-lg text-ink">{formatInr(o.total)}</span>
      </div>
      {awaitingPayment ? <p className="text-body-sm font-semibold text-warning-ink">Awaiting payment at the counter</p> : null}
      {actions.length ? <div className={cn("grid gap-2", actions.length > 1 ? "grid-cols-1 @[17rem]:grid-cols-2" : "grid-cols-1")}>{actions}</div> : null}
    </article>
  );
}

/**
 * Online-ordering status above the board: a clear active / paused message with a coloured dot that pulses
 * once when the state changes (not looping; none with reduced motion), and the pause / resume button for
 * staff allowed to use it. Both directions ask for confirmation first.
 */
function OrderingStatus({ accepting, action }: { accepting: boolean; action: ReactNode }) {
  return (
    <div role="status" className={cn(
      "flex flex-col gap-3 rounded-xl border px-4 py-3 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between",
      accepting ? "border-success/30 bg-success-bg" : "border-warning/40 bg-warning-bg",
    )}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="relative mt-1.5 flex size-3 shrink-0">
          <span key={String(accepting)} className={cn("size-3 rounded-full ring-4 motion-safe:animate-badge-bump",
            accepting ? "bg-success ring-success/20" : "bg-warning ring-warning/20")} />
        </span>
        <div className="flex flex-col">
          <p className="text-body font-semibold text-ink">{accepting ? "Online ordering is active" : "Online ordering is paused"}</p>
          <p className="text-body-sm text-ink-soft">
            {accepting ? "New orders are currently being accepted." : "Customers can't place new orders. Orders already placed still need to be completed."}
          </p>
        </div>
      </div>
      {action}
    </div>
  );
}

/** Column count: the status colour, and one gentle pulse when the number changes (not on first load). */
function ColumnCount({ count, tone }: { count: number | null; tone: Column["tone"] }) {
  const [seen, setSeen] = useState(count);
  const [bumps, setBumps] = useState(0);
  if (count !== seen) {
    if (seen !== null && count !== null) setBumps((b) => b + 1);
    setSeen(count);
  }
  return (
    <Badge key={bumps} tone={tone} className={cn("tabular-nums", bumps > 0 && "motion-safe:animate-badge-bump")}>
      {count ?? "…"}
    </Badge>
  );
}

function OrderDetailDrawer({ orderNumber, version, onClose, actionsFor }: {
  orderNumber: number | null; version: number; onClose: () => void; actionsFor: (o: StaffOrder) => ReactNode[];
}) {
  const [order, setOrder] = useState<StaffOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (orderNumber === null) return;
    let cancelled = false;
    kitchenApi.order(orderNumber).then((o) => !cancelled && (setOrder(o), setError(null)), (e: ApiError) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [orderNumber, version, attempt]);
  const o = order && order.orderNumber === orderNumber ? order : null;
  const actions = o ? actionsFor(o) : [];
  return (
    <Drawer open={orderNumber !== null} onClose={onClose} title={orderNumber ? `Order #${orderNumber}` : "Order"}
      footer={actions.length ? <div className="grid w-full gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(actions.length, 2)}, minmax(0, 1fr))` }}>{actions}</div> : undefined}>
      {error ? (
        <Alert tone="error" role="alert" title="This order could not be loaded"
          action={<Button size="sm" variant="outline" onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Try again</Button>}>{error}</Alert>
      ) : !o ? (
        <div className="flex flex-col gap-3" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3 rounded-lg border border-line p-4">
            <div>
              <StatusBadge kind="order" status={o.status} />
              <p className="mt-2 text-caption text-muted">
                Placed {o.placedAt ? `${formatTime(o.placedAt)} · ${formatDate(o.placedAt)}` : "—"}
                {o.estimatedReadyAt ? ` · Ready by ${formatTime(o.estimatedReadyAt)}` : ""}
              </p>
              {o.cancellationReason ? <p className="mt-1 text-caption text-error">Reason: {o.cancellationReason}</p> : null}
            </div>
            <Badge tone={o.fulfilmentType === "DRIVE_IN" ? "gold" : "neutral"}>{o.fulfilmentType === "DRIVE_IN" ? "Drive-in" : "Self pickup"}</Badge>
          </div>
          <DetailCard title="Customer">
            <Row label="Name" value={o.customerName} />
            <Row label="Mobile" value={<a href={`tel:${o.customerPhone}`} className="inline-flex items-center gap-1 text-brand-green hover:underline"><PhoneIcon size={14} />{formatIndianPhone(o.customerPhone)}</a>} />
            {o.pickup?.vehicleNumber ? <Row label="Vehicle" value={`${o.pickup.vehicleNumber}${o.pickup.vehicleType ? ` · ${VEHICLE_LABEL[o.pickup.vehicleType]}` : ""}${o.pickup.vehicleDescription ? ` · ${o.pickup.vehicleDescription}` : ""}`} /> : null}
            <Row label="Pickup" value={o.pickup?.slotStart ? `Slot ${formatTime(o.pickup.slotStart)}` : `${FULFILMENT_LABEL[o.fulfilmentType]} · ASAP`} />
            {o.pickup?.customerArrivedAt ? <Row label="Arrived" value={formatTime(o.pickup.customerArrivedAt)} /> : null}
          </DetailCard>
          <DetailCard title="Items">
            {o.items.map((i, idx) => (
              <div key={idx} className="flex justify-between gap-3 border-b border-line pb-2.5 text-body last:border-b-0 last:pb-0">
                <span className="flex min-w-0 gap-2 text-ink">
                  <span className="min-w-8 shrink-0 font-bold tabular-nums">{i.quantity}×</span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="break-words">{i.name}</span>
                    {i.options.length ? <span className="text-body-sm text-ink-soft">{i.options.join(" · ")}</span> : null}
                    {i.note ? <span className="w-fit rounded-md bg-brand-gold-soft px-2 py-1 text-body-sm text-ink">Note: {i.note}</span> : null}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-ink-soft">{formatInr(i.lineTotal)}</span>
              </div>
            ))}
            {o.kitchenNote ? <p className="rounded-md bg-brand-gold-soft px-3 py-2 text-body text-ink"><span className="font-semibold">Kitchen note:</span> {o.kitchenNote}</p> : null}
            <div className="flex items-center justify-between border-t border-line pt-3">
              <span className="font-semibold text-ink">{o.paymentStatus === "PAID" ? "Total, paid" : "Total, to collect"}</span>
              <span className="money text-h4 lining-nums">{formatInr(o.charges.total)}</span>
            </div>
          </DetailCard>
          {o.payments.length ? (
            <DetailCard title="Payments">
              {o.payments.map((p, i) => (
                <Row key={i} label={`${p.method === "CASH" ? "Cash" : p.method === "UPI_AT_COUNTER" ? "UPI at counter" : "Online"} · ${p.status.toLowerCase()}`}
                  value={`${formatInr(p.amount)}${p.at ? ` · ${formatTime(p.at)}` : ""}${p.collectedBy ? ` · ${p.collectedBy}` : ""}`} />
              ))}
            </DetailCard>
          ) : null}
          {o.pickup?.handedOverAt ? (
            <p className="text-body-sm text-ink-soft">Handed over at {formatTime(o.pickup.handedOverAt)}{o.pickup.handedOverBy ? ` by ${o.pickup.handedOverBy}` : ""} (pickup code verified).</p>
          ) : null}
        </div>
      )}
    </Drawer>
  );
}

function DetailCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border border-line p-4">
      <h3 className="text-label font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 text-body-sm">
      <span className="text-ink-soft">{label}</span>
      <span className="text-right text-ink">{value}</span>
    </div>
  );
}

function CollectDialog({ order, onClose, onSubmit, busy }: { order: BoardCard | StaffOrder | null; onClose: () => void; onSubmit: (method: "CASH" | "UPI_AT_COUNTER") => void; busy: boolean }) {
  const [method, setMethod] = useState<"CASH" | "UPI_AT_COUNTER">("CASH");
  const total = order ? ("total" in order ? order.total : order.charges.total) : null;
  return (
    <Modal open={!!order} onClose={onClose} title={order ? `Collect payment · #${order.orderNumber}` : "Collect payment"}
      description={total ? `Record ${formatInr(total)} received from the customer. Only record money you have actually received.` : undefined}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button loading={busy} onClick={() => onSubmit(method)}>Record {total ? formatInr(total) : "payment"}</Button>
      </>}>
      <RadioGroup legend="Received as" name="counter-method" value={method} onChange={(v) => setMethod(v as "CASH" | "UPI_AT_COUNTER")} variant="card"
        options={[{ value: "CASH", label: "Cash" }, { value: "UPI_AT_COUNTER", label: "UPI at the counter" }]} />
    </Modal>
  );
}

function HandoverDialog({ order, onClose, onDone }: { order: BoardCard | StaffOrder | null; onClose: () => void; onDone: (o: StaffOrder) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeId = useId();
  // The native dialog focuses its first control (Close) when it opens; the code field is where staff type.
  useEffect(() => {
    if (!order) return;
    const t = setTimeout(() => document.getElementById(codeId)?.focus(), 0);
    return () => clearTimeout(t);
  }, [order, codeId]);
  const close = () => {
    setCode("");
    setError(null);
    onClose();
  };
  const submit = async () => {
    if (!order) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit pickup code from the customer's order page.");
      return;
    }
    setBusy(true);
    try {
      const o = await kitchenApi.handover(order.orderNumber, code);
      setCode("");
      setError(null);
      onDone(o);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!order} onClose={close} title={order ? `Hand over order #${order.orderNumber}` : "Hand over"}
      description="Ask the customer for the 6-digit pickup code shown on their order page."
      footer={<>
        <Button variant="outline" onClick={close}>Cancel</Button>
        <Button loading={busy} onClick={submit} arrow>Verify &amp; hand over</Button>
      </>}>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Input id={codeId} label="Pickup code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric"
          autoComplete="one-time-code" maxLength={6} placeholder="000000" error={error} required
          className="text-center font-sans text-h3 font-bold tabular-nums tracking-[0.4em]" />
      </form>
      <p className="mt-3 flex items-center gap-2 text-caption text-muted"><ReceiptIcon size={14} /> Each code works once, for this order only.</p>
    </Modal>
  );
}
