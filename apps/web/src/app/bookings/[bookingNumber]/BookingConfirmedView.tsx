"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { SessionGate } from "@/components/auth/SessionGate";
import { MobileAppBar } from "@/components/layout/CustomerHeader";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AlertIcon, CheckCircleIcon, ClockIcon, CloseIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { useRestaurant } from "@/hooks/useSiteData";
import { ApiError } from "@/lib/api";
import { bookingApi, bookingIcs, type CustomerBooking } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { statusInfo } from "@/lib/status";
import { formatDate, formatIndianPhone, formatTime } from "@/lib/format";
import { directionsUrl } from "@/lib/restaurant";

/** Page headings per status. The badge wording comes from the shared customer map (lib/status). */
const HEADING: Record<string, string> = {
  CONFIRMED: "Your table is booked!",
  PENDING_APPROVAL: "Booking request received – pending review",
  SEATED: "Enjoy your meal!",
  COMPLETED: "Thank you for dining with us",
  CANCELLED: "Booking cancelled",
  DECLINED: "We couldn't accept this booking",
  NO_SHOW: "Booking marked as not attended",
};

export function BookingConfirmedView({ bookingNumber }: { bookingNumber: number }) {
  const load = useCallback(() => bookingApi.get(bookingNumber), [bookingNumber]);
  return (
    <>
      <MobileAppBar title={`Booking #${bookingNumber}`} backHref="/account/bookings" />
      <SessionGate load={load} loginPath="/login">
        {(b) => <Confirmed initial={b} />}
      </SessionGate>
    </>
  );
}

/**
 * Booking Confirmed (approved designs "Booking Confirmed – Desktop / Mobile"): status, booking
 * number, details, Add to calendar, Get directions, Back to Home. A request that needs approval
 * says so plainly. Online cancellation appears only when the restaurant has set a cutoff. No
 * SMS/WhatsApp confirmation is claimed: no messaging provider is configured yet.
 */
function Confirmed({ initial }: { initial: CustomerBooking }) {
  const [b, setB] = useState(initial);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const restaurant = useRestaurant();
  const s = { ...statusInfo("tableBooking", b.status, "customer"), heading: HEADING[b.status] ?? `Booking #${b.bookingNumber}` };
  const good = b.status === "CONFIRMED" || b.status === "SEATED" || b.status === "COMPLETED";
  const bad = ["CANCELLED", "DECLINED", "NO_SHOW"].includes(b.status);
  const directions = directionsUrl(restaurant);
  const upcoming = b.status === "CONFIRMED" || b.status === "PENDING_APPROVAL";
  const phone = b.venue.phone ?? restaurant?.phone ?? null;

  const rows: { label: string; value: string }[] = [
    { label: "Booking reference", value: `#${b.bookingNumber}` },
    { label: "Date", value: formatDate(b.startsAt, "long") },
    { label: "Time", value: formatTime(b.startsAt) },
    { label: "Guests", value: `${b.partySize} ${b.partySize === 1 ? "guest" : "guests"}` },
    { label: "Seating", value: b.seatingArea ?? "No preference" },
    ...(b.tableCount > 1 ? [{ label: "Tables", value: `${b.tableCount} tables joined` }] : []),
    ...(b.occasion ? [{ label: "Occasion", value: b.occasion }] : []),
    ...(b.specialRequest ? [{ label: "Request", value: b.specialRequest }] : []),
    ...(b.venue.address ? [{ label: "Venue", value: b.venue.address }] : []),
  ];

  const downloadIcs = () => {
    const url = URL.createObjectURL(new Blob([bookingIcs(b)], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `caffino-grand-booking-${b.bookingNumber}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const cancel = async () => {
    setBusy(true);
    try {
      setB(await bookingApi.cancel(b.bookingNumber));
      toast.show("Your booking was cancelled", "success");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setBusy(false);
      setConfirmCancel(false);
    }
  };

  return (
    <div className="container-page py-6 md:py-16">
      <div className="mx-auto flex max-w-[640px] flex-col items-center gap-5 rounded-xl border border-line bg-white px-5 py-8 text-center shadow-sm md:px-10 md:py-12">
        <span className={cn("inline-flex size-12 items-center justify-center rounded-full border-2", good ? "border-brand-green text-brand-green" : bad ? "border-error text-error" : "border-warning text-warning")} aria-hidden="true">
          {good ? <CheckCircleIcon size={28} /> : bad ? <CloseIcon size={24} /> : <ClockIcon size={24} />}
        </span>
        <Badge tone={s.tone}>{s.label}</Badge>
        <h1 className="font-display text-h2 font-bold text-ink lg:text-h1">{s.heading}</h1>
        <p className="max-w-[460px] text-body text-ink-soft">
          Booking #{b.bookingNumber} for {b.guestName} · {formatIndianPhone(b.guestPhone)}.
          {b.status === "PENDING_APPROVAL" ? " The restaurant is reviewing it and will confirm shortly; this page shows the latest status." : ""}
          {b.status === "DECLINED" && b.declinedReason ? ` Reason: ${b.declinedReason}` : ""}
        </p>

        <dl className="w-full rounded-lg bg-cream px-5 py-4 text-left">
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-4 py-1.5 text-body-sm">
              <dt className="text-ink-soft">{r.label}</dt>
              <dd className="text-right text-ink">{r.value}</dd>
            </div>
          ))}
        </dl>

        <div className="flex w-full flex-col gap-3 md:flex-row">
          {upcoming ? <Button variant="secondary" arrow className="md:flex-1" onClick={downloadIcs}>Add to calendar</Button> : null}
          {directions && upcoming ? (
            <ButtonLink href={directions} variant="outline" arrow className="md:flex-1" target="_blank" rel="noopener noreferrer">Get directions</ButtonLink>
          ) : null}
          {/* One filled action per row: "Back to Home" steps back when a calendar / WhatsApp action is offered. */}
          <ButtonLink href="/" variant={upcoming ? "ghost" : "primary"} arrow className="md:flex-1">Back to Home</ButtonLink>
        </div>

        {upcoming ? (
          <div className="flex flex-col items-center gap-2 text-caption text-muted">
            {b.cancellation.policy ? <p>{b.cancellation.policy}</p> : null}
            {b.cancellation.allowed ? (
              <>
                <p>You can cancel online until {formatTime(b.cancellation.deadline!)} on {formatDate(b.cancellation.deadline!, "medium")}.</p>
                <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(true)}>Cancel booking</Button>
              </>
            ) : (
              <p className="flex items-center gap-1.5">
                <AlertIcon size={14} />
                Need to change or cancel?{phone ? <> Call <a className="underline" href={`tel:${phone}`}>{formatIndianPhone(phone)}</a>.</> : <> Please <Link href="/contact" className="font-semibold text-brand-green underline-offset-2 hover:underline">contact the restaurant</Link>.</>}
              </p>
            )}
          </div>
        ) : null}
      </div>
      <ConfirmDialog open={confirmCancel} title="Cancel this booking?" description={`Booking #${b.bookingNumber} on ${formatDate(b.startsAt, "medium")} at ${formatTime(b.startsAt)}.`}
        confirmLabel="Cancel booking" cancelLabel="Keep booking" tone="danger" busy={busy} onConfirm={cancel} onCancel={() => setConfirmCancel(false)} />
    </div>
  );
}
