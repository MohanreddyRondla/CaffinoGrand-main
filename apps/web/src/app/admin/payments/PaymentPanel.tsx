"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Feedback";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Field";
import { CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";
import type { StaffProfile } from "@/lib/auth";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { newIdempotencyKey } from "@/lib/orders";
import {
  METHOD_LABEL, providerMethodLabel, PURPOSE_LABEL, REFUND_SOURCE_LABEL, staffPaymentsApi, type PaymentDetail,
} from "@/lib/payments";

const TX_TYPE: Record<string, string> = { AUTHORIZATION: "Authorised", CAPTURE: "Captured", FAILURE: "Failed", CASH_COLLECTION: "Collected at counter" };
const SOURCE: Record<string, string> = { CHECKOUT_CALLBACK: "Checkout (confirmed with Razorpay)", WEBHOOK: "Webhook", RECONCILIATION: "Reconciliation", STAFF: "Staff" };
const REFUND_STATUS: Record<string, { label: string; tone: "neutral" | "success" | "error" | "warning" }> = {
  PENDING: { label: "In progress", tone: "warning" }, PROCESSED: { label: "Refunded", tone: "success" }, FAILED: { label: "Failed", tone: "error" },
};

function when(at: string | null) {
  return at ? `${formatTime(at)}, ${formatDate(at, "short")}` : "—";
}

/**
 * One payment: what it was for, the provider trail (every authorisation / capture / failure with where it
 * came from), refunds and webhook deliveries. Actions: re-check with Razorpay (payments.view) and refund
 * part or all of an online payment with a reason (payments.refund).
 */
export function PaymentPanel({ staff, paymentId, onChanged, onClose }: {
  staff: StaffProfile; paymentId: string; onChanged: () => void; onClose: () => void;
}) {
  const [d, setD] = useState<PaymentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"recheck" | "refund" | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const toast = useToast();
  void staff;

  const load = useCallback(() => {
    staffPaymentsApi.get(paymentId).then((x) => { setD(x); setError(null); }, (e: ApiError) => setError(e.message));
  }, [paymentId]);
  useEffect(load, [load]);

  const recheck = async () => {
    setBusy("recheck");
    try {
      setD(await staffPaymentsApi.recheck(paymentId));
      toast.show("Checked with Razorpay", "success");
      onChanged();
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setBusy(null);
    }
  };

  if (error) {
    return (
      <div className="rounded-lg border border-line bg-white p-5">
        <Alert tone="error" role="alert" title="This payment could not be loaded" action={<Button size="sm" variant="outline" onClick={load}>Try again</Button>}>{error}</Alert>
      </div>
    );
  }
  if (!d) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-line bg-white p-5" aria-busy="true">
        <p className="sr-only" role="status">Loading payment…</p>
        <Skeleton className="h-6 w-40" /><Skeleton className="h-24" /><Skeleton className="h-16" />
      </div>
    );
  }
  const p = d.payment;
  const link = p.orderNumber ? "/admin/orders" : p.enquiryNumber ? "/admin/party-hall" : null;

  return (
    <section aria-label="Payment details" className="flex flex-col gap-5 rounded-lg border border-line bg-white p-5" data-testid="payment-panel">
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-h4 font-semibold text-ink">{p.reference ?? "Payment"}</h2>
          <p className="text-body-sm text-ink-soft">{PURPOSE_LABEL[p.purpose]} · {METHOD_LABEL[p.method]}{d.customerName ? ` · ${d.customerName}` : ""}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close payment" className="hidden rounded-md p-1 text-grey hover:bg-cream xl:inline-flex"><CloseIcon size={20} /></button>
      </header>

      <dl className="grid grid-cols-2 gap-3 text-body-sm">
        <Field label="Amount"><span className="money">{formatInr(p.amount)}</span></Field>
        <Field label="Status"><StatusBadge kind="paymentAttempt" status={p.status} /></Field>
        <Field label="Refunded"><span className="tabular-nums">{formatInr(p.amountRefunded)}</span></Field>
        <Field label="Can still refund"><span className="tabular-nums">{formatInr(d.refundable)}</span></Field>
        <Field label="Created">{when(p.createdAt)}</Field>
        <Field label="Received">{when(p.capturedAt)}</Field>
        {p.providerOrderId ? <Field label="Razorpay order"><span className="break-all font-mono text-caption">{p.providerOrderId}</span></Field> : null}
        {p.providerMethod ? <Field label="Paid by">{providerMethodLabel(p.providerMethod)}</Field> : null}
        {d.collectedBy ? <Field label="Collected by">{d.collectedBy}</Field> : null}
        {d.failureReason && !["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(p.status) ? <Field label="Last failure">{d.failureReason}</Field> : null}
      </dl>
      {d.gatewayMode === "TEST" && p.method === "RAZORPAY" ? <p className="text-caption text-muted">Razorpay Test Mode: no real money moved.</p> : null}

      <div className="flex flex-wrap gap-2">
        {d.allowedActions.includes("RECHECK") ? <Button size="sm" variant="outline" loading={busy === "recheck"} onClick={recheck}>Re-check with Razorpay</Button> : null}
        {d.allowedActions.includes("REFUND") ? <Button size="sm" variant="secondary" onClick={() => setRefundOpen(true)}>Refund</Button> : null}
        {link ? <Link href={link} className="self-center text-body-sm font-semibold text-brand-green hover:underline">Open {p.orderNumber ? "order" : "enquiry"}</Link> : null}
      </div>
      {p.method !== "RAZORPAY" ? <p className="text-caption text-muted">Cash and counter UPI payments are refunded at the counter, not online.</p> : null}

      <Block title="Refunds" empty="No refunds.">
        {d.refunds.map((r) => (
          <li key={r.id} className="flex flex-col gap-0.5 rounded-md border border-line px-3 py-2">
            <span className="flex items-center justify-between gap-2">
              <span className="money">{formatInr(r.amount)}</span>
              <Badge tone={REFUND_STATUS[r.status]?.tone ?? "neutral"}>{REFUND_STATUS[r.status]?.label ?? r.status}</Badge>
            </span>
            <span className="text-caption text-muted">{REFUND_SOURCE_LABEL[r.source] ?? r.source}{r.initiatedBy ? ` · ${r.initiatedBy}` : ""} · {when(r.createdAt)}</span>
            <span className="text-caption text-ink-soft"><span className="text-muted">Reason:</span> {r.reason}</span>
            {r.status === "FAILED" ? <span className="text-caption text-error">Razorpay did not accept this refund. No money was returned by this request.</span> : null}
            {r.failureReason || r.providerError ? (
              <details className="text-caption">
                <summary className="w-fit cursor-pointer rounded-sm text-ink-soft hover:text-ink">Technical details</summary>
                <div className="mt-1 flex flex-col gap-0.5 rounded-md bg-cream px-2 py-1.5">
                  {r.failureReason ? <span className="text-ink-soft">{r.failureReason}</span> : null}
                  {r.providerError ? (
                    <span className="break-words text-muted" data-testid="provider-error">
                      Razorpay: {[r.providerError.httpStatus ? `HTTP ${r.providerError.httpStatus}` : null, r.providerError.code,
                        r.providerError.source && `source ${r.providerError.source}`, r.providerError.step && `step ${r.providerError.step}`,
                        r.providerError.reason && `reason ${r.providerError.reason}`, r.providerError.field && `field ${r.providerError.field}`].filter(Boolean).join(" · ")}
                    </span>
                  ) : null}
                </div>
              </details>
            ) : null}
            {r.status === "PENDING" && !r.providerRefundId ? <span className="text-caption text-muted">Not yet accepted by Razorpay; retried automatically.</span> : null}
          </li>
        ))}
      </Block>

      <Block title="Payment trail" empty="Nothing recorded yet.">
        {d.transactions.map((t, i) => (
          <li key={i} className="flex flex-col gap-0.5 border-l-2 border-line pl-3">
            <span className="text-body-sm text-ink">
              {TX_TYPE[t.type] ?? t.type} · {formatInr(t.amount)}{t.providerMethod ? ` · ${providerMethodLabel(t.providerMethod)}` : ""}
              {t.status === "FAILED" ? <span className="ml-1 text-error">({t.error ?? "failed"})</span> : null}
            </span>
            <span className="text-caption text-muted">{SOURCE[t.source] ?? t.source} · {when(t.occurredAt)}</span>
          </li>
        ))}
      </Block>

      {d.webhooks.length ? (
        <details className="flex flex-col gap-2">
          <summary className="w-fit cursor-pointer rounded-sm text-label font-semibold text-ink">Razorpay notifications ({d.webhooks.length}) · technical</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {d.webhooks.map((w) => (
              <li key={w.id} className="flex justify-between gap-2 text-caption">
                <span className="break-all text-ink">{w.eventType}</span>
                <span className="shrink-0 text-muted">{w.status.toLowerCase()} · {when(w.receivedAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {refundOpen ? <RefundDialog open detail={d} busy={busy === "refund"} onClose={() => setRefundOpen(false)}
        onSubmit={async (amount, reason, key) => {
          setBusy("refund");
          try {
            setD(await staffPaymentsApi.refund(paymentId, amount, reason, key));
            setRefundOpen(false);
            toast.show(`Refund of ${formatInr(amount)} sent to Razorpay`, "success");
            onChanged();
            return null;
          } catch (e) {
            return e as ApiError;
          } finally {
            setBusy(null);
          }
        }} /> : null}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

function Block({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-label font-semibold text-ink">{title}</h3>
      {children.length ? <ul className="flex flex-col gap-2">{children}</ul> : empty ? <p className="text-body-sm text-muted">{empty}</p> : null}
    </div>
  );
}

/** Amount (defaults to everything still refundable) and a required reason. One Idempotency-Key per dialog. */
function RefundDialog({ open, detail, busy, onClose, onSubmit }: {
  open: boolean; detail: PaymentDetail; busy: boolean; onClose: () => void;
  onSubmit: (amount: string, reason: string, key: string) => Promise<ApiError | null>;
}) {
  const [amount, setAmount] = useState(detail.refundable);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; reason?: string; form?: string }>({});
  const key = useRef(newIdempotencyKey());
  // Ignores a second click while the first request is on its way (the button also disables itself, but only after a
  // re-render). Even if two requests did go out, they carry the same key and the server returns one refund.
  const sending = useRef(false);


  const submit = async () => {
    const next: typeof errors = {};
    const value = Number(amount);
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || value <= 0) next.amount = "Enter an amount above ₹0, e.g. 150 or 150.50.";
    else if (value > Number(detail.refundable)) next.amount = `You can refund at most ${formatInr(detail.refundable)}.`;
    if (reason.trim().length < 3) next.reason = "Please give a reason (it is kept in the audit log).";
    setErrors(next);
    if (Object.keys(next).length) { focusFirstProblem("dialog[open]"); return; }
    if (sending.current) return;
    sending.current = true;
    let err: ApiError | null;
    try {
      err = await onSubmit(amount, reason.trim(), key.current);
    } finally {
      sending.current = false;
    }
    if (err) {
      const field = err.fields.find((f) => f.field === "amount" || f.field === "reason");
      setErrors(field ? { [field.field]: field.message } : { form: err.message });
      focusFirstProblem("dialog[open]");
      if (err.code === "IDEMPOTENCY_KEY_REUSED") key.current = newIdempotencyKey();
    }
  };

  const full = Number(amount) === Number(detail.refundable);
  return (
    <Modal open={open} onClose={onClose} title="Refund payment" dismissible={!busy}
      description={`${detail.payment.reference ?? "Payment"} · ${formatInr(detail.payment.amount)} paid online. The refund goes back to the customer's original payment method through Razorpay.`}
      footer={<>
        <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="danger" loading={busy} onClick={submit}>{full ? "Refund in full" : "Refund"} {/^\d+(\.\d{1,2})?$/.test(amount) ? formatInr(amount) : ""}</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <Input label="Amount" prefix="₹" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.trim())} error={errors.amount}
          hint={`Up to ${formatInr(detail.refundable)}. Partial refunds are allowed.`} required />
        <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={3} error={errors.reason} required
          hint="Follow the applicable cancellation / refund policy. The reason is recorded with your name." />
        {detail.payment.purpose !== "ORDER" ? (
          <p className="text-caption text-ink-soft">Party hall: a refund that would leave a confirmed booking without its full advance is refused. Cancel the booking first if the advance is to be refunded.</p>
        ) : null}
        {errors.form ? <p role="alert" className="text-body-sm text-error">{errors.form}</p> : null}
      </div>
    </Modal>
  );
}
