"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { AlertIcon, PhoneIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { ReasonDialog } from "@/components/ui/ReasonDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";
import type { StaffProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { formatDate, formatIndianPhone, formatInr, formatTime } from "@/lib/format";
import { eventLabel, PAYMENT_METHODS, staffHallApi, suggestedAdvance, waLink, type StaffEnquiry } from "@/lib/party-hall";
import { hasPermission } from "@/lib/permissions";

type Dialog = { kind: "quote" } | { kind: "payment" } | { kind: "lost" } | { kind: "cancel" } | { kind: "void"; paymentId: string; amount: string } | null;
type Fields = Record<string, string>;

/** "10000.50" → 1000050 (whole paise, no floating-point rounding). */
function toPaise(v: string): number {
  const [r, p = "0"] = v.split(".");
  return Number(r) * 100 + Number(p.padEnd(2, "0").slice(0, 2));
}

const METHOD_LABEL: Record<string, string> = { ...Object.fromEntries(PAYMENT_METHODS.map((m) => [m.value, m.label])), RAZORPAY: "Online (Razorpay)" };

/**
 * Enquiry detail (the right-hand panel of Admin – Party Hall): details, internal note, Call and
 * WhatsApp (click-to-chat, sent by the staff member), Send quotation, Hold date / Release hold,
 * Record payment, "Mark as confirmed (advance received)" – enabled only once the full required
 * advance is received – Mark lost, Cancel and Complete. Buttons follow the API's allowed actions.
 */
export function EnquiryPanel({ staff, enquiryNumber, onChanged, onClose, inDrawer = false }: {
  staff: StaffProfile; enquiryNumber: number; onChanged: () => void; onClose: () => void;
  /** Shown inside a Drawer that already has the "Enquiry #n" title. */
  inDrawer?: boolean;
}) {
  const toast = useToast();
  const [e, setE] = useState<StaffEnquiry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [fields, setFields] = useState<Fields>({});
  const [fieldErrors, setFieldErrors] = useState<Fields>({});

  const load = useCallback(() => {
    staffHallApi.get(enquiryNumber).then((d) => { setE(d); setNote(d.internalNote ?? ""); setError(null); }, (x: ApiError) => setError(x.message));
  }, [enquiryNumber]);
  useEffect(load, [load]);

  if (error) return <p role="alert" className="rounded-md bg-error-bg px-4 py-3 text-body-sm">{error}</p>;
  if (!e) return <div className="h-96 animate-pulse rounded-lg bg-cream" aria-busy="true" />;

  const can = (a: StaffEnquiry["allowedActions"][number]) => e.allowedActions.includes(a);
  const q = e.quotation;
  const paid = q?.advancePaid ?? "0.00";
  const required = q?.advanceRequired ?? null;
  const short = required ? Math.max(0, Number(required) - Number(paid)) : null;
  /** A customer may be paying online right now: recording a payment closes their checkout, but warn first. */
  const live = e.onlineInProgress;
  const onlineNotice = live ? (
    <p role="status" className="flex items-start gap-2 rounded-md bg-brand-gold-soft px-3 py-2 text-body-sm text-ink" data-testid="online-in-progress">
      <AlertIcon size={18} className="mt-0.5 shrink-0 text-warning" />
      <span>
        {live.status === "AUTHORIZED"
          ? <>An online {live.kind === "ADVANCE" ? "advance" : "balance"} payment of {formatInr(live.amount)} is being confirmed by Razorpay.</>
          : <>The customer opened online payment for {formatInr(live.amount)} at {formatTime(live.startedAt)}{live.checkoutClosesAt ? <> (open until {formatTime(live.checkoutClosesAt)})</> : null}.</>}
        {" "}Recording a payment now closes their payment screen; if they finish paying in that moment, it is still recorded and flagged for a refund check.
      </span>
    </p>
  ) : null;
  /** Voiding must not leave a confirmed (or completed) booking below its required advance; the API refuses it too. */
  const voidWouldUnderpay = (amount: string) => (e.status === "CONFIRMED" || e.status === "COMPLETED") && required !== null
    && toPaise(paid) - toPaise(amount) < toPaise(required);

  const run = async (key: string, action: () => Promise<StaffEnquiry>, done: string) => {
    setBusy(key);
    try {
      const d = await action();
      setE(d);
      setNote(d.internalNote ?? "");
      toast.show(done, "success");
      setDialog(null);
      onChanged();
    } catch (x) {
      const a = x as ApiError;
      if (a.fields?.length) { setFieldErrors(Object.fromEntries(a.fields.map((f) => [f.field, f.message]))); focusFirstProblem("dialog[open]"); }
      else toast.show(a.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const open = (d: Dialog, initial: Fields = {}) => { setFields(initial); setFieldErrors({}); setDialog(d); };
  const set = (k: string) => (ev: { target: { value: string } }) => setFields((f) => ({ ...f, [k]: ev.target.value }));
  const suggestion = suggestedAdvance(e.suggestedAdvanceRule, fields.total ?? "");

  const message = q
    ? `Hello ${e.contactName}, thank you for your Caffino Grand Party Hall enquiry #${e.enquiryNumber} (${eventLabel(e.eventType)}, ${formatDate(e.startsAt, "medium")}, ${e.guestCount} guests). Our quotation: ${formatInr(q.quotedAmount)}${q.advanceRequired ? `, advance to confirm ${formatInr(q.advanceRequired)}` : ""}.${q.note ? ` ${q.note}` : ""}`
    : `Hello ${e.contactName}, thank you for your Caffino Grand Party Hall enquiry #${e.enquiryNumber}.`;

  // The one filled button: the furthest next step the API currently allows.
  const next = can("CONFIRM") ? "confirm" : can("COMPLETE") ? "complete" : can("HOLD") ? "hold" : can("QUOTE") ? "quote" : null;

  const rows: { label: string; value: ReactNode }[] = [
    { label: "Event", value: eventLabel(e.eventType) },
    { label: "Date & slot", value: `${formatDate(e.startsAt, "medium")} · ${formatTime(e.startsAt)} – ${formatTime(e.endsAt)}` },
    { label: "Guests", value: e.guestCount },
    ...(e.packageName ? [{ label: "Package", value: `${e.packageName}${e.packagePricePerPerson ? ` · ${formatInr(e.packagePricePerPerson)}/person` : ""}` }] : []),
    ...(e.estimate ? [{ label: "Estimate", value: formatInr(e.estimate) }] : []),
    ...(e.budgetPerPerson ? [{ label: "Budget", value: `${formatInr(e.budgetPerPerson)} / person` }] : []),
    { label: "Contact", value: `${e.contactName} · ${formatIndianPhone(e.contactPhone)}` },
    ...(e.contactEmail ? [{ label: "Email", value: e.contactEmail }] : []),
    ...(e.requirements ? [{ label: "Requirements", value: e.requirements }] : []),
  ];

  return (
    <section aria-label={`Enquiry #${e.enquiryNumber}`} className="flex flex-col gap-4 rounded-lg border border-line bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className={cn("text-h4 font-semibold text-ink", inDrawer && "sr-only")}>Enquiry #{e.enquiryNumber}</h2>
          <StatusBadge kind="partyHall" status={e.status} />
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} className="hidden xl:inline-flex">Close</Button>
      </div>

      <dl className="flex flex-col gap-2 text-body-sm">
        {rows.map((r) => <div key={r.label} className="flex justify-between gap-3"><dt className="shrink-0 text-ink-soft">{r.label}</dt><dd className="text-right text-ink whitespace-pre-line">{r.value}</dd></div>)}
      </dl>

      {e.conflicts.length ? (
        <div role="status" className="flex gap-2 rounded-md bg-warning-bg px-3 py-2 text-caption text-ink">
          <AlertIcon size={16} className="mt-0.5 shrink-0 text-warning" />
          <span>Other enquiries for this slot: {e.conflicts.map((c) => `#${c.enquiryNumber} (${c.contactName}, ${c.status === "APPROVED" ? "date held" : c.status.toLowerCase()})`).join("; ")}. Only one can be held or confirmed.</span>
        </div>
      ) : null}

      {q ? (
        <div className="flex flex-col gap-1 rounded-md bg-cream px-3 py-3 text-body-sm">
          <div className="flex justify-between"><span className="text-ink-soft">Quoted total</span><span className="money">{formatInr(q.quotedAmount)}</span></div>
          {required ? <div className="flex justify-between"><span className="text-ink-soft">Advance required</span><span className="tabular-nums">{formatInr(required)}</span></div> : null}
          <div className="flex justify-between"><span className="text-ink-soft">Received so far</span><span className="tabular-nums">{formatInr(paid)}</span></div>
          {q.holdExpiresAt ? <p className="mt-1 text-caption text-warning-ink">Date held until {formatTime(q.holdExpiresAt)}, {formatDate(q.holdExpiresAt, "medium")} – released automatically if the advance is not received.</p> : null}
          {q.note ? <p className="mt-1 text-caption text-ink-soft">{q.note}</p> : null}
        </div>
      ) : null}

      {onlineNotice}
      {e.payments.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-label font-semibold text-ink">Payments</h3>
          <ul className="flex flex-col gap-2 text-body-sm">
            {e.payments.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-2 rounded-md border border-line px-3 py-2">
                <span className="flex flex-col">
                  <span className={p.status === "VOIDED" ? "text-muted line-through" : "text-ink"}>{formatInr(p.amount)} · {p.kind === "ADVANCE" ? "Advance" : "Balance"} · {METHOD_LABEL[p.method] ?? p.method}</span>
                  <span className="text-caption text-muted">
                    {p.reference ? `Ref ${p.reference} · ` : ""}{p.receivedAt ? formatDate(p.receivedAt, "short") : ""}{p.recordedBy ? ` · ${p.recordedBy}` : ""}
                    {p.status === "VOIDED" ? ` · voided: ${p.voidReason}` : ""}
                  </span>
                  {Number(p.refundedAmount) > 0 ? <span className="text-caption text-muted">{formatInr(p.refundedAmount)} refunded</span> : null}
                </span>
                {p.method === "RAZORPAY" && p.onlinePaymentId && hasPermission(staff.permissions, "payments.view") ? (
                  // Online payments are refunded through Razorpay (Admin – Payments), never voided.
                  <ButtonLink size="sm" variant="ghost" href={`/admin/payments?payment=${p.onlinePaymentId}`}>View payment</ButtonLink>
                ) : null}
                {p.status === "RECEIVED" && p.method !== "RAZORPAY" && hasPermission(staff.permissions, "party_hall.record_payment") ? (
                  voidWouldUnderpay(p.amount) ? (
                    <span className="flex max-w-[140px] flex-col items-end gap-0.5 text-right">
                      <Button size="sm" variant="ghost" disabled aria-describedby={`void-note-${p.id}`}>Void</Button>
                      <span id={`void-note-${p.id}`} className="text-caption text-muted">Needed for the confirmed advance</span>
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => open({ kind: "void", paymentId: p.id, amount: p.amount })}>Void</Button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {can("NOTE") ? (
        <div className="flex flex-col gap-2">
          <Textarea label="Internal note" value={note} onChange={(ev) => setNote(ev.target.value)} rows={2} maxLength={2000} placeholder="Add a follow-up note…" hint="Visible to staff only" />
          {note !== (e.internalNote ?? "") ? (
            <div><Button size="sm" variant="outline" loading={busy === "note"} onClick={() => run("note", () => staffHallApi.note(e.enquiryNumber, note), "Note saved.")}>Save note</Button></div>
          ) : null}
        </div>
      ) : e.internalNote ? <p className="text-body-sm text-ink-soft">Note: {e.internalNote}</p> : null}

      <div className="grid grid-cols-2 gap-2">
        <ButtonLink href={`tel:${e.contactPhone}`} variant="outline" size="sm" iconLeft={<PhoneIcon size={16} />}>Call</ButtonLink>
        <ButtonLink href={waLink(e.contactPhone, message)} variant="secondary" size="sm" arrow target="_blank" rel="noopener noreferrer">WhatsApp</ButtonLink>
      </div>
      <p className="-mt-2 text-caption text-muted">WhatsApp opens a chat with the message filled in; you send it yourself.</p>

      <div className="flex flex-col gap-2">
        {can("QUOTE") ? (
          <Button fullWidth arrow variant={next === "quote" ? "primary" : "outline"} onClick={() => open({ kind: "quote" }, { total: q?.quotedAmount ?? "", advance: q?.advanceRequired ?? "", note: q?.note ?? "" })}>
            {q ? "Revise quotation" : "Send quotation"}
          </Button>
        ) : null}
        {can("HOLD") ? (
          <Button fullWidth variant={next === "hold" ? "primary" : "outline"} loading={busy === "hold"} onClick={() => run("hold", () => staffHallApi.hold(e.enquiryNumber), `Date held for ${e.holdHours} hours.`)}>
            Customer accepted – hold date ({e.holdHours} h)
          </Button>
        ) : e.status === "QUOTED" && e.holdHours == null ? (
          <p className="text-caption text-muted">Date holds are unavailable until the owner sets the hold length in Hall setup.</p>
        ) : null}
        {can("RELEASE_HOLD") ? <Button fullWidth variant="ghost" loading={busy === "release"} onClick={() => run("release", () => staffHallApi.releaseHold(e.enquiryNumber), "Hold released.")}>Release hold</Button> : null}
        {can("RECORD_PAYMENT") ? <Button fullWidth variant="outline" onClick={() => open({ kind: "payment" }, { kind: "ADVANCE", method: "CASH", amount: short ? short.toFixed(2) : "", reference: "", note: "" })}>Record payment</Button> : null}
        {e.status === "QUOTED" || e.status === "APPROVED" ? (
          <>
            <Button fullWidth variant={next === "confirm" ? "primary" : "outline"} arrow disabled={!can("CONFIRM")} loading={busy === "confirm"}
              onClick={() => run("confirm", () => staffHallApi.confirm(e.enquiryNumber), `Enquiry #${e.enquiryNumber} confirmed.`)}>
              Mark as confirmed (advance received)
            </Button>
            {!can("CONFIRM") && short !== null && short > 0 ? <p className="text-caption text-muted">Available once the full advance is received ({formatInr(short.toFixed(2))} still due).</p> : null}
          </>
        ) : null}
        {can("COMPLETE") ? <Button fullWidth variant={next === "complete" ? "primary" : "outline"} loading={busy === "complete"} onClick={() => run("complete", () => staffHallApi.complete(e.enquiryNumber), "Event completed.")}>Mark event completed</Button> : null}
        {can("LOST") || can("CANCEL") ? (
          <div className="mt-1 flex flex-col gap-2 border-t border-line pt-3">
            {can("LOST") ? <Button fullWidth variant="ghost" onClick={() => open({ kind: "lost" }, { reason: "" })}>Mark as lost</Button> : null}
            {can("CANCEL") ? <Button fullWidth variant="ghost" onClick={() => open({ kind: "cancel" }, { reason: "" })}>Cancel booking</Button> : null}
          </div>
        ) : null}
      </div>

      {e.timeline.length ? (
        <details className="text-body-sm">
          <summary className="cursor-pointer text-ink-soft">History ({e.timeline.length})</summary>
          <ul className="mt-2 flex flex-col gap-1 text-caption text-muted">
            {e.timeline.map((t, i) => <li key={i}>{formatDate(t.at, "short")} {formatTime(t.at)} · <Badge tone="neutral" dot={false}>{t.status.toLowerCase()}</Badge>{t.note ? ` ${t.note}` : ""}</li>)}
          </ul>
        </details>
      ) : null}

      <Modal open={dialog?.kind === "quote"} onClose={() => setDialog(null)} title={q ? "Revise quotation" : "Send quotation"} dismissible={busy !== "quote"}
        description="The customer sees this on their enquiry page. Share it by WhatsApp or a call; nothing is sent automatically."
        footer={<><Button variant="outline" onClick={() => setDialog(null)} disabled={busy === "quote"}>Back</Button>
          <Button loading={busy === "quote"} disabled={!fields.total || fields.advance === undefined || fields.advance === ""}
            onClick={() => run("quote", () => staffHallApi.quote(e.enquiryNumber, fields.total, fields.advance, fields.note?.trim() || null), "Quotation saved.")}>Save quotation</Button></>}>
        <div className="flex flex-col gap-4">
          <Input label="Quoted total" prefix="₹" inputMode="decimal" value={fields.total ?? ""} onChange={set("total")} error={fieldErrors.quotedAmount} required />
          <Input label="Advance required to confirm" prefix="₹" inputMode="decimal" value={fields.advance ?? ""} onChange={set("advance")} error={fieldErrors.advanceRequiredAmount} required
            hint={suggestion ? `Rule: ${formatInr(suggestion)}` : e.suggestedAdvanceRule ? undefined : "No advance rule is set; enter the amount (0 if none)."} />
          {suggestion && suggestion !== fields.advance ? <div><Button size="sm" variant="ghost" onClick={() => setFields((f) => ({ ...f, advance: suggestion }))}>Use rule amount ({formatInr(suggestion)})</Button></div> : null}
          <Textarea label="Note" value={fields.note ?? ""} onChange={set("note")} rows={3} maxLength={1000} optional />
        </div>
      </Modal>

      <Modal open={dialog?.kind === "payment"} onClose={() => setDialog(null)} title="Record payment" dismissible={busy !== "payment"} description="Record money received in person (cash, UPI, bank transfer, card at the counter). Online payments are recorded automatically."
        footer={<><Button variant="outline" onClick={() => setDialog(null)} disabled={busy === "payment"}>Back</Button>
          <Button loading={busy === "payment"} disabled={!fields.amount}
            onClick={() => run("payment", () => staffHallApi.recordPayment(e.enquiryNumber, { kind: fields.kind, method: fields.method, amount: fields.amount, reference: fields.reference?.trim() || null, note: fields.note?.trim() || null }), "Payment recorded.")}>Record payment</Button></>}>
        {onlineNotice}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Type" value={fields.kind ?? "ADVANCE"} onChange={set("kind")} options={[{ value: "ADVANCE", label: "Advance" }, { value: "BALANCE", label: "Balance" }]} />
          <Select label="Method" value={fields.method ?? "CASH"} onChange={set("method")} options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))} />
          <Input label="Amount" prefix="₹" inputMode="decimal" value={fields.amount ?? ""} onChange={set("amount")} error={fieldErrors.amount} required />
          <Input label="Receipt / reference" value={fields.reference ?? ""} onChange={set("reference")} maxLength={100} error={fieldErrors.reference}
            hint={fields.method === "CASH" ? "Optional for cash" : "Required"} />
          <div className="sm:col-span-2"><Input label="Note" value={fields.note ?? ""} onChange={set("note")} maxLength={300} optional /></div>
        </div>
      </Modal>

      <ReasonDialog open={dialog?.kind === "lost" || dialog?.kind === "cancel" || dialog?.kind === "void"} onCancel={() => setDialog(null)}
        title={dialog?.kind === "lost" ? "Mark as lost" : dialog?.kind === "cancel" ? "Cancel confirmed booking" : `Void payment${dialog?.kind === "void" ? ` of ${formatInr(dialog.amount)}` : ""}`}
        description={dialog?.kind === "cancel" ? "Any refund is handled outside the system." : dialog?.kind === "lost" ? "The customer sees this reason." : "Use when a payment was recorded in error."}
        confirmLabel={dialog?.kind === "lost" ? "Mark as lost" : dialog?.kind === "cancel" ? "Cancel booking" : "Void payment"}
        busy={busy === "lost" || busy === "cancel" || busy === "void"}
        onConfirm={(r) => {
          if (dialog?.kind === "lost") void run("lost", () => staffHallApi.lost(e.enquiryNumber, r), "Marked as lost.");
          else if (dialog?.kind === "cancel") void run("cancel", () => staffHallApi.cancel(e.enquiryNumber, r), "Booking cancelled.");
          else if (dialog?.kind === "void") void run("void", () => staffHallApi.voidPayment(e.enquiryNumber, dialog.paymentId, r), "Payment voided.");
        }} />
    </section>
  );
}
