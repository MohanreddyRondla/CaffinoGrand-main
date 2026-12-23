"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ReasonDialog } from "@/components/ui/ReasonDialog";
import { Chip } from "@/components/ui/Choice";
import { EmptyState } from "@/components/ui/Feedback";
import { AlertIcon, PlusIcon, SettingsIcon } from "@/components/ui/icons";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { SOURCE_LABEL, staffBookingApi, type AdminBooking, type AdminBookingList, type BookingRange } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { formatDate, formatIndianPhone, formatTime } from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { NewBookingDrawer } from "./NewBookingDrawer";
import { SetupDrawer } from "./SetupDrawer";

const RANGES: { key: BookingRange; label: string; short?: string }[] = [
  { key: "today", label: "Today" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "week", label: "This week" },
  { key: "approval", label: "Needs approval", short: "Approval" },
];

type ReasonDialog = { kind: "decline" | "cancel"; booking: AdminBooking } | null;

/**
 * Table bookings board (Admin – Table Bookings / Admin Bookings – Mobile): Today, Tomorrow, This
 * week, Needs approval; Approve / Decline, Seat, Complete, No-show, Cancel; slot capacity; walk-in
 * or phone booking drawer; and the booking setup (rules, hours, tables) that online booking needs.
 * Buttons appear only for actions the API allows now; the API checks again. Refreshes every 30 s.
 */
export function BookingsBoard({ staff }: { staff: StaffProfile }) {
  const toast = useToast();
  const [range, setRange] = useState<BookingRange>("today");
  const [data, setData] = useState<AdminBookingList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ReasonDialog>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const canManage = hasPermission(staff.permissions, "table_bookings.manage");

  const load = useCallback(() => {
    staffBookingApi.list(range).then(
      (d) => { setData(d); setError(null); },
      (e: ApiError) => setError(e.message),
    );
  }, [range]);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 30_000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  const run = async (key: string, action: () => Promise<AdminBooking>, done: (b: AdminBooking) => string) => {
    setBusy(key);
    try {
      const b = await action();
      toast.show(done(b), "success");
      return true;
    } catch (e) {
      toast.show((e as ApiError).message, "error");
      return false;
    } finally {
      setBusy(null);
      load();
    }
  };

  const actions = (b: AdminBooking): ReactNode => {
    const n = b.bookingNumber;
    const a = b.allowedActions;
    const out: ReactNode[] = [];
    if (a.includes("DECLINE")) out.push(<Button key="d" size="sm" variant="outline" arrow onClick={() => setDialog({ kind: "decline", booking: b })}>Decline</Button>);
    if (a.includes("APPROVE")) out.push(<Button key="a" size="sm" arrow loading={busy === `approve-${n}`} onClick={() => run(`approve-${n}`, () => staffBookingApi.approve(n), (r) => `Booking #${n} approved · ${r.tables.join(" + ")}`)}>Approve</Button>);
    if (a.includes("SEAT")) out.push(<Button key="s" size="sm" variant="outline" arrow loading={busy === `seat-${n}`} onClick={() => run(`seat-${n}`, () => staffBookingApi.seat(n), () => `Booking #${n}: guests seated.`)}>Seat</Button>);
    if (a.includes("COMPLETE")) out.push(<Button key="c" size="sm" variant="outline" arrow loading={busy === `complete-${n}`} onClick={() => setConfirm({ kind: "complete", booking: b })}>Complete</Button>);
    if (a.includes("NO_SHOW")) out.push(<Button key="n" size="sm" variant="ghost" loading={busy === `noshow-${n}`} onClick={() => setConfirm({ kind: "noshow", booking: b })}>No-show</Button>);
    if (a.includes("CANCEL") && !a.includes("DECLINE")) out.push(<Button key="x" size="sm" variant="ghost" onClick={() => setDialog({ kind: "cancel", booking: b })}>Cancel</Button>);
    return out.length ? <div className="flex flex-wrap justify-end gap-2">{out}</div> : null;
  };

  const [confirm, setConfirm] = useState<{ kind: "complete" | "noshow"; booking: AdminBooking } | null>(null);
  const confirmAction = async () => {
    if (!confirm) return;
    const n = confirm.booking.bookingNumber;
    const ok = confirm.kind === "complete"
      ? await run(`complete-${n}`, () => staffBookingApi.complete(n), () => `Booking #${n} completed · table free.`)
      : await run(`noshow-${n}`, () => staffBookingApi.noShow(n), () => `Booking #${n} marked as no-show.`);
    if (ok) setConfirm(null);
  };

  const submitReason = async (text: string) => {
    if (!dialog) return;
    const n = dialog.booking.bookingNumber;
    const ok = dialog.kind === "decline"
      ? await run(`decline-${n}`, () => staffBookingApi.decline(n, text), () => `Booking #${n} declined.`)
      : await run(`cancel-${n}`, () => staffBookingApi.cancel(n, text), () => `Booking #${n} cancelled.`);
    if (ok) setDialog(null);
  };

  const multiDay = range === "week" || range === "approval";
  const columns: Column<AdminBooking>[] = [
    {
      key: "time", header: "Time", width: multiDay ? "150px" : "110px", primary: true,
      cell: (b) => (
        <span className="font-semibold whitespace-nowrap text-ink">
          {multiDay ? `${formatDate(b.startsAt, "short")} · ` : ""}{formatTime(b.startsAt)}
          <span className="md:hidden"> · {b.partySize} {b.partySize === 1 ? "guest" : "guests"}</span>
        </span>
      ),
    },
    {
      key: "guest", header: "Guest",
      cell: (b) => (
        <span className="flex min-w-48 flex-col gap-0.5">
          <span className="font-semibold text-ink">{b.guestName}</span>
          <a className="w-fit text-ink-soft tabular-nums hover:underline" href={`tel:${b.guestPhone}`}>{formatIndianPhone(b.guestPhone)}</a>
          <span className="text-caption text-muted">#{b.bookingNumber} · {SOURCE_LABEL[b.source]}{b.occasion ? ` · ${b.occasion}` : ""}</span>
          {b.specialRequest ? (
            <span className="mt-1 w-fit rounded-sm bg-brand-gold-soft px-2 py-0.5 text-caption text-ink">Request: {b.specialRequest}</span>
          ) : null}
        </span>
      ),
    },
    { key: "guests", header: "Guests", width: "72px", align: "center", hideOnMobile: true, cell: (b) => <span className="tabular-nums">{b.partySize}</span> },
    {
      key: "seating", header: "Seating", width: "170px",
      cell: (b) => (
        <span className="flex flex-col">
          <span>{b.seatingPreference ?? "No preference"}</span>
          {b.tables.length ? <span className="text-caption text-muted">Table{b.tables.length > 1 ? "s" : ""} {b.tables.join(" + ")}</span> : null}
        </span>
      ),
    },
    { key: "status", header: "Status", width: "140px", cell: (b) => <StatusBadge kind="tableBooking" status={b.status} /> },
  ];

  if (error && !data) {
    return <EmptyState icon={<AlertIcon />} title="Bookings could not be loaded" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />;
  }

  const capacity = data?.capacity;
  return (
    <div className="flex flex-col gap-5 pb-20 md:pb-0">
      <p className="text-body-sm text-ink-soft" aria-live="polite">
        {data ? `${data.counts.bookings} ${data.counts.bookings === 1 ? "booking" : "bookings"} · ${data.counts.guests} guests · ${data.counts.awaitingApproval} awaiting approval` : "Loading bookings…"}
      </p>

      {data && !data.onlineOpen ? (
        <div role="status" className="flex flex-col gap-3 rounded-lg border border-brand-gold bg-brand-gold-soft p-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <AlertIcon size={20} className="mt-0.5 shrink-0 text-warning" />
            <div className="flex flex-col gap-1 text-body-sm text-ink">
              <p className="font-semibold">Online table booking is not open to customers yet.</p>
              <ul className="list-disc pl-5 text-ink-soft">{data.missing.map((m) => <li key={m.code}>{m.message}</li>)}</ul>
            </div>
          </div>
          <Button size="sm" variant="outline" iconLeft={<SettingsIcon size={16} />} onClick={() => setSetupOpen(true)} className="shrink-0">Booking setup</Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Bookings to show" className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <Chip key={r.key} selected={range === r.key} onClick={() => setRange(r.key)}
              count={r.key === "approval" && data ? data.counts.awaitingApproval : undefined}>
              <span className={cn(r.short && "hidden sm:inline")}>{r.label}</span>{r.short ? <span className="sm:hidden">{r.short}</span> : null}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Always here, open or not: where tables are added, edited, switched off and deleted. */}
          <Button size="sm" variant="outline" iconLeft={<SettingsIcon size={16} />} onClick={() => setSetupOpen(true)}>Tables and setup</Button>
          {canManage ? (
            <Button size="sm" iconLeft={<PlusIcon size={16} />} onClick={() => setNewOpen(true)}>Walk-in / phone booking</Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
        <section aria-labelledby="bookings-title" className="overflow-hidden rounded-lg border border-line bg-white">
          <h2 id="bookings-title" className="px-5 py-4 text-h4 font-semibold text-ink">Bookings</h2>
          <DataTable caption="Table bookings" columns={columns} rows={data?.bookings ?? []} rowKey={(b) => String(b.bookingNumber)}
            loading={!data} rowActions={canManage ? actions : undefined}
            emptyTitle={range === "approval" ? "Nothing awaiting approval" : "No bookings"}
            emptyDescription={range === "approval" ? "Booking requests that need approval will appear here." : "Walk-ins and phone bookings can be added with the button above."} />
        </section>

        <section aria-labelledby="capacity-title" className="rounded-lg border border-line bg-white">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 id="capacity-title" className="text-h4 font-semibold text-ink">Slot capacity</h2>
            <button type="button" onClick={() => setSetupOpen(true)} className="text-body font-semibold text-brand-green hover:underline">
              {hasPermission(staff.permissions, "tables.manage") || hasPermission(staff.permissions, "settings.manage") ? "Edit slots" : "View setup"}
            </button>
          </div>
          <div className="flex flex-col gap-4 px-5 pb-5">
            {capacity && capacity.slots.length ? (
              <>
                <p className="text-caption text-muted">{formatDate(`${capacity.date}T12:00:00+05:30`, "medium")} · {capacity.totalTables} {capacity.totalTables === 1 ? "table" : "tables"}</p>
                {capacity.slots.map((s) => {
                  const pct = capacity.totalTables ? Math.round((s.tablesInUse / capacity.totalTables) * 100) : 0;
                  return (
                    <div key={s.startsAt} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-body-sm">
                        <span className="text-ink">{formatTime(s.startsAt)}</span>
                        <span className="text-caption text-muted">{s.tablesInUse}/{capacity.totalTables} tables</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-cream" role="meter" aria-valuemin={0} aria-valuemax={capacity.totalTables} aria-valuenow={s.tablesInUse}
                        aria-label={`${formatTime(s.startsAt)}: ${s.tablesInUse} of ${capacity.totalTables} tables in use`}>
                        <div className={cn("h-full rounded-full", pct >= 90 ? "bg-error" : pct >= 60 ? "bg-warning" : "bg-brand-green")} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </>
            ) : (
              <p className="text-body-sm text-ink-soft">{data ? "No booking slots on this day. Slots come from the booking hours and slot length in the setup." : "Loading…"}</p>
            )}
          </div>
        </section>
      </div>

      <ReasonDialog open={!!dialog} onCancel={() => setDialog(null)}
        title={dialog?.kind === "decline" ? `Decline booking #${dialog.booking.bookingNumber}` : `Cancel booking #${dialog?.booking.bookingNumber ?? ""}`}
        description="The guest sees this reason on their booking page."
        placeholder="e.g. Fully booked at that time"
        confirmLabel={dialog?.kind === "decline" ? "Decline booking" : "Cancel booking"}
        busy={!!dialog && (busy === `decline-${dialog.booking.bookingNumber}` || busy === `cancel-${dialog.booking.bookingNumber}`)}
        onConfirm={(text) => void submitReason(text)} />
      <ConfirmDialog open={!!confirm}
        title={confirm?.kind === "complete" ? `Complete booking #${confirm.booking.bookingNumber}?` : `Mark booking #${confirm?.booking.bookingNumber ?? ""} as a no-show?`}
        description={confirm?.kind === "complete" ? "The guests have left; their table becomes free for other bookings." : "Use this only when the guests did not arrive. They see “Not attended” on their booking."}
        confirmLabel={confirm?.kind === "complete" ? "Complete booking" : "Mark as no-show"}
        tone={confirm?.kind === "noshow" ? "danger" : "default"}
        busy={!!confirm && (busy === `complete-${confirm.booking.bookingNumber}` || busy === `noshow-${confirm.booking.bookingNumber}`)}
        onConfirm={() => void confirmAction()} onCancel={() => setConfirm(null)} />

      {canManage ? <NewBookingDrawer open={newOpen} onClose={() => setNewOpen(false)} dates={data?.bookableDates ?? []} seatingAreas={data?.seatingAreas ?? []}
        onSaved={(b) => { setNewOpen(false); toast.show(`Booking #${b.bookingNumber} saved · ${b.tables.join(" + ")}`, "success"); load(); }} /> : null}
      <SetupDrawer open={setupOpen} onClose={() => setSetupOpen(false)} onChanged={load} />
    </div>
  );
}
