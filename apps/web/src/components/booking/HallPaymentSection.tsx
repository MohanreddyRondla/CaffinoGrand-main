"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CardIcon, ClockIcon } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { formatDate, formatInr } from "@/lib/format";
import { hallApi, type CustomerEnquiry } from "@/lib/party-hall";
import { openCheckout, paymentsApi } from "@/lib/payments";

const METHOD: Record<string, string> = {
  RAZORPAY: "Online", CASH: "Cash", UPI_MANUAL: "UPI", BANK_TRANSFER: "Bank transfer", CARD_AT_COUNTER: "Card at counter",
};

/**
 * Party hall payments for the customer: pay the advance (quoted / date held) or, once confirmed, the
 * balance online through Razorpay, plus the payments received so far. Paying never confirms the
 * booking by itself: the restaurant confirms once the full advance is received.
 */
export function HallPaymentSection({ enquiry, onChanged }: { enquiry: CustomerEnquiry; onChanged: (e: CustomerEnquiry) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const online = enquiry.online;
  const n = enquiry.enquiryNumber;

  const pay = async () => {
    if (!online) return;
    setBusy(true);
    setMessage(null);
    try {
      const session = await paymentsApi.hallCheckout(n, online.kind);
      // While Checkout is open, keep checking the amount due: if staff record a payment or change the quotation,
      // Checkout is closed before the customer can pay an amount that is no longer due.
      const outcome = await openCheckout(session, {
        check: async () => {
          const fresh = await hallApi.get(n);
          const now = fresh.online;
          if (now && now.kind === online.kind && now.amountDue === session.amount) return null;
          onChanged(fresh);
          return now
            ? `The amount due has changed to ${formatInr(now.amountDue)}. This payment screen was closed and nothing was charged. Please review the new amount.`
            : "Nothing is due online any more. This payment screen was closed and nothing was charged.";
        },
      });
      if (outcome.kind === "completed") {
        setMessage({ tone: "info", text: "Confirming your payment with Razorpay…" });
        const updated = await paymentsApi.hallVerify(n, outcome.result);
        onChanged(updated);
        setMessage(updated.online?.kind === online.kind && updated.online.amountDue === online.amountDue
          ? { tone: "info", text: "Your payment is being confirmed. This page will show it once Razorpay confirms it." }
          : null);
      } else if (outcome.kind === "stale") {
        setMessage({ tone: "error", text: outcome.message });
      } else if (outcome.kind === "failed") {
        setMessage({ tone: "error", text: `${outcome.message} No money was taken for this attempt. You can try again.` });
      }
    } catch (e) {
      setMessage({ tone: "error", text: (e as ApiError).message || "Payment could not be started. Please try again." });
      hallApi.get(n).then(onChanged, () => undefined);
    } finally {
      setBusy(false);
    }
  };

  if (!online && enquiry.payments.length === 0) return null;
  return (
    <section aria-labelledby="hall-payments" className="w-full rounded-lg border border-line px-5 py-4 text-left" data-testid="hall-payments">
      <h2 id="hall-payments" className="mb-2 flex items-center gap-2 text-label font-semibold text-ink">
        <CardIcon size={18} className="text-brand-green" /> Payments
      </h2>
      {enquiry.payments.length ? (
        <ul className="mb-3 flex flex-col gap-1 text-body-sm">
          {enquiry.payments.map((p, i) => (
            <li key={i} className="flex justify-between gap-4">
              <span className="text-ink-soft">{p.kind === "ADVANCE" ? "Advance" : "Balance"} · {METHOD[p.method] ?? p.method}{p.receivedAt ? ` · ${formatDate(p.receivedAt, "medium")}` : ""}</span>
              <span className="text-ink tabular-nums">
                {formatInr(p.amount)}
                {Number(p.refundedAmount) > 0 ? <span className="block text-right text-caption text-muted">{formatInr(p.refundedAmount)} refunded</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {online ? (
        <div className="flex flex-col gap-3">
          {online.testMode ? (
            <p className="rounded-md bg-cream px-3 py-2 text-caption text-ink-soft">Test mode: payments use Razorpay test cards and UPI. No real money is charged.</p>
          ) : null}
          {online.processing ? (
            <p className="flex items-start gap-2 text-body-sm text-ink-soft"><ClockIcon size={18} className="mt-0.5 shrink-0 text-brand-green" />A payment is being confirmed. Please check again in a few minutes.</p>
          ) : (
            <>
              <p className="text-body-sm text-ink-soft">
                {online.kind === "ADVANCE"
                  ? <>Pay the advance of {formatInr(online.amountDue)} online by UPI, card or net banking. Our team confirms your booking once the full advance is received.</>
                  : <>Pay the remaining balance of {formatInr(online.amountDue)} online by UPI, card or net banking.</>}
              </p>
              <Button arrow loading={busy} onClick={pay} className="self-start">
                {online.kind === "ADVANCE" ? `Pay advance ${formatInr(online.amountDue)}` : `Pay balance ${formatInr(online.amountDue)}`}
              </Button>
            </>
          )}
        </div>
      ) : null}
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "mt-3 text-body-sm text-error" : "mt-3 text-body-sm text-ink-soft"}>{message.text}</p>
      ) : null}
    </section>
  );
}
