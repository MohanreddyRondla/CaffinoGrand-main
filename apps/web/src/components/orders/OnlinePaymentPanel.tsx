"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { AlertIcon, CardIcon, CheckIcon, ClockIcon } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { orderingApi, type CustomerOrder } from "@/lib/orders";
import { openCheckout, paymentsApi, providerMethodLabel, type OrderPaymentState } from "@/lib/payments";

const STATE: Record<OrderPaymentState, { label: string; tone: BadgeTone }> = {
  AWAITING: { label: "Payment pending", tone: "warning" },
  PROCESSING: { label: "Confirming payment", tone: "info" },
  PAID: { label: "Paid", tone: "success" },
  FAILED: { label: "Payment failed", tone: "error" },
  EXPIRED: { label: "Not paid", tone: "neutral" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
  PARTIALLY_REFUNDED: { label: "Partly refunded", tone: "neutral" },
};

/**
 * Razorpay's failure description is shown to the customer only when it reads as plain language
 * (e.g. "Payment declined by the bank"). Anything that looks technical (error codes, field names,
 * ids, very long text) is replaced by a neutral sentence; staff still see the full detail in admin.
 */
export function customerFailureReason(reason: string | null | undefined): string | null {
  if (!reason) return null;
  const text = reason.trim();
  const technical = text.length > 160 || /[_{}<>[\]=]|\b[A-Z]{2,}_[A-Z]|\b(pay|order|rfnd|rzp)_[A-Za-z0-9]{6,}|\bhttps?:|\bnull\b|\bundefined\b/i.test(text);
  return technical ? "The payment was not completed." : text;
}

const REFUND_STATUS: Record<string, string> = { PENDING: "Refund in progress", PROCESSED: "Refunded", FAILED: "Refund failed – we will contact you" };

/**
 * Online payment on order tracking: pay / retry while the order is waiting for payment, "confirming"
 * while Razorpay finishes, then paid / refunded with the refund lines. Nothing is shown as paid until
 * our API has confirmed it with Razorpay.
 */
export function OnlinePaymentPanel({ order, autoStart, onChanged }: { order: CustomerOrder; autoStart?: boolean; onChanged: (o: CustomerOrder) => void }) {
  const online = order.online;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const started = useRef(false);
  const n = order.orderNumber;

  const pay = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const session = await paymentsApi.orderCheckout(n);
      const outcome = await openCheckout(session);
      if (outcome.kind === "completed") {
        setMessage({ tone: "info", text: "Confirming your payment with Razorpay…" });
        onChanged(await paymentsApi.orderVerify(n, outcome.result));
        setMessage(null);
      } else if (outcome.kind === "failed") {
        // The reason from Razorpay is shown above (failureReason) once the order is reloaded.
        setMessage({ tone: "error", text: "No money was taken for this attempt. You can try again." });
        onChanged(await orderingApi.order(n));
      }
    } catch (e) {
      const err = e as ApiError;
      setMessage({ tone: "error", text: err.message || "Payment could not be started. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (autoStart && !started.current && online?.canPay) {
      started.current = true;
      void pay();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, online?.canPay]);

  if (!online) return null;
  const state = STATE[online.state];
  const method = providerMethodLabel(online.method);

  return (
    <section aria-labelledby="online-payment" className="rounded-xl border border-line bg-white p-4 md:p-6" data-testid="online-payment">
      <div className="flex items-center justify-between gap-3">
        <h2 id="online-payment" className="flex items-center gap-2 font-display text-h4 font-bold text-ink">
          <CardIcon size={20} className="text-brand-green" /> Online payment
        </h2>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>

      {online.testMode ? (
        <p className="mt-3 rounded-md bg-cream px-3 py-2 text-caption text-ink-soft">
          Test mode: payments use Razorpay test cards and UPI. No real money is charged.
        </p>
      ) : null}

      {online.state === "AWAITING" || online.state === "FAILED" ? (
        <div className="mt-4 flex flex-col gap-3">
          {online.state === "FAILED" ? (
            <p className="flex items-start gap-2 text-body-sm text-ink"><AlertIcon size={18} className="mt-0.5 shrink-0 text-error" />{customerFailureReason(online.failureReason) ?? "The payment was not completed."}</p>
          ) : null}
          <p className="text-body-sm text-ink-soft">
            {online.canPay
              ? <>Pay {formatInr(order.charges.total)} by UPI, card or net banking to send your order to the kitchen{online.payBy ? <> — please pay by <strong className="text-ink">{formatTime(online.payBy)}</strong>, after which the order is cancelled</> : null}.</>
              : "The time to pay for this order has ended. It will be cancelled shortly."}
          </p>
          {online.canPay ? (
            <Button arrow loading={busy} onClick={pay} className="self-start">
              {online.state === "FAILED" ? "Try payment again" : `Pay ${formatInr(order.charges.total)}`}
            </Button>
          ) : null}
        </div>
      ) : null}

      {online.state === "PROCESSING" ? (
        <p className="mt-4 flex items-start gap-2 text-body-sm text-ink-soft">
          <ClockIcon size={18} className="mt-0.5 shrink-0 text-brand-green" />
          Your payment was received by Razorpay and is being confirmed. This page updates by itself.
        </p>
      ) : null}

      {online.state === "PAID" || online.state === "REFUNDED" || online.state === "PARTIALLY_REFUNDED" ? (
        <p className="mt-4 flex items-start gap-2 text-body-sm text-ink">
          <CheckIcon size={18} className="mt-0.5 shrink-0 text-brand-green" />
          {formatInr(order.charges.total)} paid online{method ? ` by ${method}` : ""}.
        </p>
      ) : null}

      {online.state === "EXPIRED" ? (
        <p className="mt-4 text-body-sm text-ink-soft">This order was not paid. If money was taken from your account, it is refunded automatically.</p>
      ) : null}

      {online.refunds.length ? (
        <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-4" aria-label="Refunds">
          {online.refunds.map((r, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 text-body-sm">
              <span className="text-ink">{REFUND_STATUS[r.status] ?? r.status}</span>
              <span className="text-ink tabular-nums">{formatInr(r.amount)}
                <span className="ml-2 text-caption text-muted">{formatDate(r.processedAt ?? r.requestedAt)}</span>
              </span>
            </li>
          ))}
          <li className="text-caption text-muted">Refunds go back to the original payment method. Your bank may take a few working days to show them.</li>
        </ul>
      ) : null}

      {message ? (
        // Shown after an attempt: a warning tone (amber icon, ink text), not error red, because it is
        // reassurance ("No money was taken…") or a retryable problem.
        <Alert tone={message.tone === "error" ? "warning" : "info"} role={message.tone === "error" ? "alert" : "status"} size="sm" className="mt-3">
          {message.text}
        </Alert>
      ) : null}
    </section>
  );
}
