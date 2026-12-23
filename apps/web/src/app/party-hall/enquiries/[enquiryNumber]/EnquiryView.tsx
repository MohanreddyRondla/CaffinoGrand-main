"use client";

import { useCallback, useState } from "react";
import { SessionGate } from "@/components/auth/SessionGate";
import { HallPaymentSection } from "@/components/booking/HallPaymentSection";
import { MobileAppBar } from "@/components/layout/CustomerHeader";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CheckCircleIcon, ClockIcon, CloseIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { useRestaurant } from "@/hooks/useSiteData";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { statusInfo } from "@/lib/status";
import { formatDate, formatIndianPhone, formatInr, formatTime } from "@/lib/format";
import { eventLabel, hallApi, waLink, type CustomerEnquiry } from "@/lib/party-hall";

/** Page headings per status. The badge wording comes from the shared customer map (lib/status). */
const HEADING: Record<string, string> = {
  REQUESTED: "Thanks! We’ve got your enquiry.",
  QUOTED: "Your quotation is ready",
  APPROVED: "Your date is being held",
  CONFIRMED: "Your event is booked!",
  COMPLETED: "Thank you for celebrating with us",
  REJECTED: "This enquiry is closed",
  CANCELLED: "This enquiry was cancelled",
  EXPIRED: "This enquiry is closed",
};

export function EnquiryView({ enquiryNumber }: { enquiryNumber: number }) {
  const load = useCallback(() => hallApi.get(enquiryNumber), [enquiryNumber]);
  return (
    <>
      <MobileAppBar title={`Enquiry #${enquiryNumber}`} backHref="/account/bookings" />
      <SessionGate load={load} loginPath="/login">
        {(e) => <Enquiry initial={e} />}
      </SessionGate>
    </>
  );
}

/**
 * Enquiry Sent (approved designs "Enquiry Sent – Desktop / Mobile"), which also shows the
 * quotation and status as the enquiry moves on. No response time is promised and no message is
 * claimed to have been sent: staff contact the customer themselves.
 */
function Enquiry({ initial }: { initial: CustomerEnquiry }) {
  const [e, setE] = useState(initial);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const restaurant = useRestaurant();
  const s = { ...statusInfo("partyHall", e.status, "customer"), heading: HEADING[e.status] ?? `Enquiry #${e.enquiryNumber}` };
  // Only the restaurant's confirmation makes it a booking (a quote or an advance alone does not).
  const confirmed = e.status === "CONFIRMED" || e.status === "COMPLETED";
  const good = e.status === "CONFIRMED" || e.status === "COMPLETED" || e.status === "REQUESTED";
  const closed = ["REJECTED", "CANCELLED", "EXPIRED"].includes(e.status);
  const q = e.quotation;
  const advanceReceived = !!q?.advanceRequired && Number(q.advancePaid) >= Number(q.advanceRequired);
  const whatsapp = restaurant?.whatsapp ? waLink(restaurant.whatsapp, `Hello, this is about my party hall enquiry #${e.enquiryNumber}.`) : null;

  const rows = [
    { label: "Event", value: eventLabel(e.eventType) },
    ...(e.packageName ? [{ label: "Package", value: e.packageName }] : []),
    { label: "Date", value: formatDate(e.startsAt, "long") },
    { label: "Time", value: `${formatTime(e.startsAt)} – ${formatTime(e.endsAt)}` },
    { label: "Guests", value: `${e.guestCount} guests` },
    ...(e.estimate && !q ? [{ label: "Estimate", value: `${formatInr(e.estimate)} (not a quotation)` }] : []),
  ];

  const withdraw = async () => {
    setBusy(true);
    try {
      setE(await hallApi.withdraw(e.enquiryNumber));
      toast.show("Your enquiry was withdrawn", "success");
    } catch (err) {
      toast.show((err as ApiError).message, "error");
    } finally {
      setBusy(false);
      setConfirmWithdraw(false);
    }
  };

  return (
    <div className="container-page py-6 md:py-16">
      <div className="mx-auto flex max-w-[640px] flex-col items-center gap-5 rounded-xl border border-line bg-white px-5 py-8 text-center shadow-sm md:px-10 md:py-12">
        <span className={cn("inline-flex size-12 items-center justify-center rounded-full border-2", closed ? "border-grey text-grey" : good ? "border-brand-green text-brand-green" : "border-warning text-warning")} aria-hidden="true">
          {closed ? <CloseIcon size={24} /> : good ? <CheckCircleIcon size={28} /> : <ClockIcon size={24} />}
        </span>
        <Badge tone={s.tone}>{s.label}</Badge>
        <h1 className="font-display text-h2 font-bold text-ink lg:text-h1">{s.heading}</h1>
        <p className="max-w-[480px] text-body text-ink-soft">
          Enquiry #{e.enquiryNumber}.{" "}
          {e.status === "REQUESTED" ? <>Our team will contact you on {formatIndianPhone(e.contactPhone)}.</> : null}
          {(e.status === "QUOTED" || e.status === "APPROVED") && advanceReceived ? "Your advance has been received. Our team will confirm your booking." : null}
          {e.status === "QUOTED" && !advanceReceived ? (e.online ? "You can pay the advance online below, or contact our team to arrange it." : "Please contact our team to accept the quotation and arrange the advance.") : null}
          {e.status === "APPROVED" && !advanceReceived && q?.holdExpiresAt ? <>Your date is held until {formatTime(q.holdExpiresAt)}, {formatDate(q.holdExpiresAt, "medium")}. Pay the advance before then to confirm.</> : null}
          {e.status === "REJECTED" && e.lostReason ? `Note from the restaurant: ${e.lostReason}` : null}
        </p>

        <dl className="w-full rounded-lg bg-cream px-5 py-4 text-left">
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-4 py-1.5 text-body-sm"><dt className="text-ink-soft">{r.label}</dt><dd className="text-right text-ink">{r.value}</dd></div>
          ))}
        </dl>

        {q ? (
          <section aria-labelledby="quotation" className="w-full rounded-lg border border-line px-5 py-4 text-left">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 id="quotation" className="text-label font-semibold text-ink">Quotation</h2>
              <Badge tone={confirmed ? "success" : "neutral"} dot={false}>{confirmed ? "Booking confirmed" : "Not confirmed yet"}</Badge>
            </div>
            <dl className="text-body-sm">
              <div className="flex items-baseline justify-between gap-4 py-1.5"><dt className="text-ink-soft">Quotation total</dt><dd className="money text-price text-ink">{formatInr(q.quotedAmount)}</dd></div>
              {q.advanceRequired ? <div className="flex justify-between gap-4 py-1"><dt className="text-ink-soft">Advance needed to confirm</dt><dd className="text-ink tabular-nums">{formatInr(q.advanceRequired)}</dd></div> : null}
              <div className="flex justify-between gap-4 py-1"><dt className="text-ink-soft">Paid so far</dt><dd className="text-ink tabular-nums">{formatInr(q.advancePaid)}</dd></div>
              {e.online ? (
                <div className="flex justify-between gap-4 border-t border-line pt-2 mt-1"><dt className="font-semibold text-ink">{e.online.kind === "ADVANCE" ? "Advance due now" : "Balance due now"}</dt><dd className="money text-ink">{formatInr(e.online.amountDue)}</dd></div>
              ) : null}
            </dl>
            {q.note ? <p className="mt-2 text-body-sm whitespace-pre-line text-ink-soft">{q.note}</p> : null}
          </section>
        ) : null}

        <HallPaymentSection enquiry={e} onChanged={setE} />

        <div className="flex w-full flex-col gap-3 md:flex-row">
          {whatsapp ? <ButtonLink href={whatsapp} variant="secondary" arrow className="md:flex-1" target="_blank" rel="noopener noreferrer">Chat on WhatsApp</ButtonLink> : null}
          <ButtonLink href="/party-hall#packages" variant="outline" arrow className="md:flex-1">View packages</ButtonLink>
          {/* One filled action per view: "Back to Home" steps back when WhatsApp or an online payment is offered. */}
          <ButtonLink href="/" variant={whatsapp || e.online?.available ? "ghost" : "primary"} arrow className="md:flex-1">Back to Home</ButtonLink>
        </div>

        <div className="flex flex-col items-center gap-2 text-caption text-muted">
          {!closed && e.status !== "CONFIRMED" && e.status !== "COMPLETED" ? <p>This is not a confirmed booking until the full advance is received and our team confirms it.</p> : null}
          {e.cancellationPolicy ? <p>{e.cancellationPolicy}</p> : null}
          {e.canWithdraw ? <Button variant="ghost" size="sm" onClick={() => setConfirmWithdraw(true)}>Withdraw enquiry</Button> : null}
        </div>
      </div>
      <ConfirmDialog open={confirmWithdraw} title="Withdraw this enquiry?" description={`Enquiry #${e.enquiryNumber} for ${formatDate(e.startsAt, "medium")}.`}
        confirmLabel="Withdraw" cancelLabel="Keep enquiry" tone="danger" busy={busy} onConfirm={withdraw} onCancel={() => setConfirmWithdraw(false)} />
    </div>
  );
}
