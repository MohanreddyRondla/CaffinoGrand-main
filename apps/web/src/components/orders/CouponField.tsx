"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CheckCircleIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { formatInr } from "@/lib/format";
import type { Quote } from "@/lib/orders";

type FieldState = {
  /** The code in the cart (applied, being checked, or refused). */
  applied: string | null;
  /** The server's confirmation of the applied coupon: what it gives and how much it saves on this cart. */
  coupon?: { headline?: string | null; discountAmount?: string | null } | null;
  /** Why the code in the cart was refused. */
  error: string | null;
  /** Something the customer should know that is not a refusal, e.g. "log in at checkout to use it". */
  notice?: string | null;
  /** The code has been sent and the answer is not back yet. */
  checking?: boolean;
};

/**
 * What the coupon field should show for a cart and its latest quote. The server decides everything:
 * a code counts as applied only when the quote for this exact cart says so.
 */
export function couponFieldState(code: string | null, quote: Quote | null, loading: boolean): FieldState {
  if (!code) return { applied: null, error: null };
  const confirmed = quote?.coupon?.code === code ? quote.coupon : null;
  if (confirmed) return { applied: code, coupon: confirmed, error: null };
  // An answer for a different code or an older cart says nothing about this one yet.
  if (loading || !quote) return { applied: code, error: null, checking: true };
  if (quote.couponErrorCode === "COUPON_LOGIN_REQUIRED") {
    return { applied: code, error: null, notice: "Log in at checkout to use this coupon. Your discount is worked out then." };
  }
  return { applied: code, error: quote.couponError ?? "This coupon could not be applied." };
}

/**
 * Coupon code + Apply (Cart / Checkout designs). Validation and the discount come from the server
 * through the quote; this field only shows the result: checking, applied (with what it saves),
 * or refused (with the reason and a way to remove the code).
 */
export function CouponField({ applied, coupon, error, notice, checking, onApply, onRemove, busy, filledButton, className }: FieldState & {
  onApply: (code: string) => void;
  onRemove: () => void;
  busy?: boolean;
  /** Mobile cart uses a filled green Apply button. */
  filledButton?: boolean;
  className?: string;
}) {
  const [code, setCode] = useState("");
  // The field can appear twice on a page (desktop summary and mobile list), so its ids must be unique.
  const id = useId();
  const inputId = `${id}-code`;
  const errorId = `${id}-error`;
  const remove = (
    <button type="button" onClick={() => { setCode(""); onRemove(); }}
      className="shrink-0 text-body-sm font-semibold text-brand-green underline-offset-2 hover:underline">
      Remove<span className="sr-only"> coupon {applied}</span>
    </button>
  );

  if (applied && checking && !error) {
    return (
      <div role="status" className={cn("flex items-center gap-3 rounded-md border border-line bg-white px-4 py-3", className)}>
        <Spinner size={18} />
        <p className="text-body-sm text-ink-soft">Checking <span className="font-semibold text-ink">{applied}</span>…</p>
      </div>
    );
  }
  if (applied && notice && !error) {
    return (
      <div role="status" className={cn("flex items-start justify-between gap-3 rounded-md border border-brand-gold bg-brand-gold-soft px-4 py-3", className)}>
        <p className="min-w-0 text-body-sm text-ink"><span className="font-semibold">{applied}</span> saved. {notice}</p>
        {remove}
      </div>
    );
  }
  if (applied && !error) {
    const saves = coupon?.discountAmount && Number(coupon.discountAmount) > 0 ? formatInr(coupon.discountAmount) : null;
    return (
      <div role="status" data-coupon-applied className={cn("flex items-start justify-between gap-3 rounded-md border border-brand-green/25 bg-brand-green-soft px-4 py-3", className)}>
        <div className="flex min-w-0 items-start gap-2.5">
          <CheckCircleIcon size={20} className="mt-0.5 shrink-0 text-brand-green" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-body-sm text-ink">
              <span className="font-semibold tracking-wide">{applied}</span>
              {coupon?.headline ? <> — {coupon.headline} applied</> : <> applied</>}
            </p>
            {saves ? <p className="text-caption font-semibold text-brand-green-deep">You save {saves}</p> : null}
          </div>
        </div>
        {remove}
      </div>
    );
  }
  return (
    <form
      className={cn("flex flex-col gap-1.5", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) onApply(code.trim());
      }}
    >
      <div className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">Coupon code</label>
        <input
          id={inputId}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Coupon code"
          autoComplete="off"
          maxLength={30}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-12 min-w-0 flex-1 rounded-md border border-line bg-white px-4 text-body text-ink outline-none placeholder:text-muted focus:border-brand-green focus:ring-1 focus:ring-inset focus:ring-brand-green"
        />
        <Button type="submit" variant={filledButton ? "secondary" : "outline"} arrow loading={busy} disabled={!code.trim()} className="shrink-0">
          Apply
        </Button>
      </div>
      {error ? (
        <div className="flex items-start justify-between gap-3">
          <p id={errorId} role="alert" className="min-w-0 text-caption text-error">
            {applied ? <><span className="font-semibold">{applied}</span>: </> : null}{error}
          </p>
          {applied ? remove : null}
        </div>
      ) : null}
    </form>
  );
}
