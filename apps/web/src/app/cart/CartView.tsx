"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DietMarker } from "@/components/food/DietMarker";
import { FoodImage } from "@/components/food/FoodImage";
import { QuantitySelector } from "@/components/food/QuantitySelector";
import { ChargesList } from "@/components/orders/ChargesList";
import { AvailableOffers } from "@/components/orders/AvailableOffers";
import { CouponField, couponFieldState } from "@/components/orders/CouponField";
import { MethodCards } from "@/components/orders/MethodCards";
import { useQuote } from "@/components/orders/useQuote";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { BagIcon, CarIcon, CartIcon, ScooterIcon, TrashIcon } from "@/components/ui/icons";
import { useCustomerSession, useRestaurant } from "@/hooks/useSiteData";
import { cartStore, MAX_QUANTITY, toInput, useHydrated, type CartLine } from "@/lib/cart";
import { cn } from "@/lib/cn";
import { formatInr } from "@/lib/format";
import type { Fulfilment, QuoteLine } from "@/lib/orders";

/**
 * Cart (Cart – Desktop / Mobile): how the order will be collected, the items with quantity and
 * remove, coupon, and the bill from the server quote. Lines the menu no longer allows (removed,
 * unavailable, changed options) are flagged and must be removed before checkout.
 */
export function CartView() {
  const router = useRouter();
  const session = useCustomerSession();
  const restaurant = useRestaurant();
  const { cart, quote, error, loading } = useQuote();
  const [confirmClear, setConfirmClear] = useState(false);
  const lines = cart.lines;
  const count = lines.reduce((s, l) => s + l.quantity, 0);
  const ordering = restaurant?.ordering;
  const paused = ordering ? !ordering.acceptingOrders : false;
  const hydrated = useHydrated();

  if (!hydrated) {
    return (
      <div className="container-page grid gap-4 py-6 md:py-10 lg:grid-cols-[minmax(0,1fr)_400px]" aria-busy="true" aria-label="Loading your cart">
        <div className="flex flex-col gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        <Skeleton className="hidden h-80 rounded-xl lg:block" />
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="container-page py-10 md:py-16">
        <EmptyState
          icon={<CartIcon />}
          title="Your cart is empty"
          description="Browse the menu and add dishes for self pickup or drive-in pickup."
          action={<ButtonLink href="/menu" arrow>Browse the menu</ButtonLink>}
        />
      </div>
    );
  }

  const byIndex = new Map((quote?.lines ?? []).map((q) => [q.index, q]));
  const blocking = quote ? quote.lines.filter((l) => l.issue) : [];
  const otherIssues = quote ? quote.issues.filter((i) => i.lineIndex === null) : [];
  const couponNeedsLogin = quote?.couponErrorCode === "COUPON_LOGIN_REQUIRED";
  const couponState = couponFieldState(cart.couponCode, quote, loading);
  const offerLines = cart.lines.map(toInput);
  // A guest's coupon is checked once they log in at checkout, so it must not stop them getting there.
  const onlyNeedsLogin = !!quote && couponNeedsLogin && quote.itemCount > 0 && quote.issues.length === 0;
  const canCheckout = !!quote && (quote.checkoutReady || onlyNeedsLogin) && !paused && !loading;
  const checkoutHref = session.status === "signed-in" ? "/checkout" : `/login?next=${encodeURIComponent("/checkout")}`;

  const proceed = () => router.push(checkoutHref);
  const fulfilmentOptions = [
    { value: "SELF_PICKUP", label: "Self pickup", note: "At the counter", icon: <BagIcon size={22} />, disabled: ordering ? !ordering.selfPickup : false },
    { value: "DRIVE_IN", label: "Drive-in pickup", note: "Brought to your car", icon: <CarIcon size={22} />, disabled: ordering ? !ordering.driveIn : false },
    { value: "DELIVERY", label: "Delivery", note: "Coming soon", icon: <ScooterIcon size={22} />, disabled: true },
  ];

  const summary = (
    <div className="flex flex-col gap-5">
      <div className="hidden flex-col gap-3 md:flex">
        <CouponField {...couponState} onApply={(code) => cartStore.setCoupon(code)} onRemove={() => cartStore.setCoupon(null)} busy={loading && !!cart.couponCode} />
        <AvailableOffers lines={offerLines} fulfilment={cart.fulfilment} appliedCode={quote?.coupon?.code ?? null} onApply={(code) => cartStore.setCoupon(code)} />
      </div>
      {quote ? <ChargesList charges={quote.charges} couponCode={quote.coupon?.code} /> : <SummarySkeleton />}
    </div>
  );

  return (
    <div className="container-page grid gap-4 pt-4 pb-32 md:gap-8 md:py-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start xl:gap-8">
      <div className="flex min-w-0 flex-col gap-4 md:gap-8">
        {paused ? (
          <Alert tone="warning" role="status">
            We&apos;re not taking online orders right now. Your cart is saved; please check back soon.
          </Alert>
        ) : null}

        <section aria-labelledby="collect" className="rounded-xl border border-line bg-white p-4 md:border-0 md:bg-transparent md:p-0">
          <h2 id="collect" className="mb-3 text-label font-semibold text-ink md:mb-4 md:font-display md:text-h4 md:font-bold">How will you collect?</h2>
          <MethodCards
            name="fulfilment"
            legend="How will you collect?"
            hideLegend
            value={cart.fulfilment}
            onChange={(v) => cartStore.setFulfilment(v as Fulfilment)}
            options={fulfilmentOptions}
          />
        </section>

        <section aria-labelledby="items" className="rounded-xl border border-line bg-white p-4 md:border-0 md:bg-transparent md:p-0">
          <div className="mb-3 flex items-center justify-between gap-4 md:mb-4">
            <h2 id="items" className="text-label font-semibold text-ink md:font-display md:text-h4 md:font-bold">Items ({count})</h2>
            <button type="button" onClick={() => setConfirmClear(true)} className="hidden min-h-11 items-center rounded-sm px-1 text-body-sm text-ink-soft hover:text-error hover:underline md:inline-flex">
              Clear cart
            </button>
          </div>

          {blocking.length > 0 ? (
            <div role="alert" className="mb-4 flex flex-col gap-2 rounded-md border border-error/40 bg-error-bg px-4 py-3 text-body-sm text-ink">
              <p className="font-semibold">Please update your cart to continue.</p>
              <ul className="list-disc pl-5">{blocking.map((l) => <li key={l.index}>{l.issueMessage}</li>)}</ul>
              <div>
                <Button size="sm" variant="outline" onClick={() => cartStore.removeKeys(blocking.map((b) => lines[b.index]?.key).filter(Boolean) as string[])}>
                  Remove unavailable items
                </Button>
              </div>
            </div>
          ) : null}

          <ul className="flex flex-col gap-3 md:gap-4">
            {lines.map((line, i) => <CartRow key={line.key} line={line} quoted={byIndex.get(i)} />)}
          </ul>
          <div className="mt-6 hidden md:block"><ButtonLink href="/menu" variant="outline" arrow>Add more items</ButtonLink></div>
        </section>

        {/* Mobile: coupon and bill below the items (Cart – Mobile) */}
        <div className="flex flex-col gap-3 md:hidden">
          <CouponField {...couponState} onApply={(code) => cartStore.setCoupon(code)} onRemove={() => cartStore.setCoupon(null)} filledButton />
          <AvailableOffers lines={offerLines} fulfilment={cart.fulfilment} appliedCode={quote?.coupon?.code ?? null} onApply={(code) => cartStore.setCoupon(code)} />
        </div>
        <section aria-label="Bill summary" className="rounded-xl border border-line bg-white p-4 md:hidden">
          <h2 className="mb-3 text-label font-semibold text-ink">Bill summary</h2>
          {quote ? <ChargesList charges={quote.charges} couponCode={quote.coupon?.code} /> : <SummarySkeleton />}
          <ChargesNote />
        </section>
      </div>

      <aside aria-labelledby="summary" className="hidden rounded-xl border border-line bg-white p-6 shadow-sm md:flex md:flex-col md:gap-5 lg:sticky lg:top-28">
        <h2 id="summary" className="font-display text-h4 font-bold text-ink">Order Summary</h2>
        {summary}
        {otherIssues.map((i) => <p key={i.code} className="text-body-sm text-error">{i.message}</p>)}
        {error ? <p className="text-body-sm text-error">{error.message}</p> : null}
        <Button fullWidth arrow disabled={!canCheckout} onClick={proceed}>Proceed to Checkout</Button>
        <ChargesNote />
      </aside>

      {/* Mobile sticky total + checkout (Cart – Mobile) */}
      <div data-sticky-actions className="fixed inset-x-0 bottom-0 z-(--z-sticky) flex items-center gap-4 border-t border-line bg-white px-4 pt-3 pb-safe-bar md:hidden">
        <div className="flex flex-col">
          <span className="text-caption text-muted">Total</span>
          <span className="money text-h4 text-ink lining-nums">{quote ? formatInr(quote.charges.total) : "…"}</span>
        </div>
        <Button className="flex-1" arrow disabled={!canCheckout} onClick={proceed}>Proceed to Checkout</Button>
      </div>

      {/* Emptying the whole cart cannot be undone, so it asks first. */}
      <ConfirmDialog
        open={confirmClear}
        title="Clear your cart?"
        description={`All ${count} ${count === 1 ? "item" : "items"} will be removed from your cart.`}
        confirmLabel="Clear cart"
        cancelLabel="Keep items"
        tone="danger"
        onConfirm={() => { cartStore.clear(); setConfirmClear(false); }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}

function CartRow({ line, quoted }: { line: CartLine; quoted?: QuoteLine }) {
  const issue = quoted?.issue ?? null;
  const options = [line.portionName, ...(line.addOnNames ?? [])].filter(Boolean).join(" · ");
  const unit = quoted?.unitPrice ?? line.unitPrice;
  const total = quoted?.lineTotal ?? null;
  // Mobile (Cart – Mobile): photo, name (two lines), options, line total and quantity; a small
  // "Remove" link stands in for the desktop trash icon. Desktop (Cart – Desktop): one row.
  return (
    <li className={cn("flex flex-col gap-2 md:flex-row md:items-center md:gap-4 md:rounded-xl md:border md:bg-white md:p-4", issue ? "md:border-error/50" : "md:border-line")}>
      <div className="flex min-w-0 flex-1 items-start gap-3 md:items-center md:gap-4">
        <FoodImage src={line.imageUrl} alt="" placeholder="" muted={!!issue} sizes="80px" className="size-14 shrink-0 rounded-md md:size-20" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-start gap-2">
            <DietMarker type={line.dietType} className="mt-0.5 shrink-0" />
            <Link href={`/menu/item/${line.slug}`} className="line-clamp-2 text-body font-semibold text-ink hover:text-brand-green md:line-clamp-1">{line.name}</Link>
          </div>
          {options ? <p className="line-clamp-2 text-caption text-muted md:truncate">{options}</p> : null}
          {line.note ? <p className="line-clamp-2 text-caption text-muted md:truncate">Note: {line.note}</p> : null}
          {issue ? null : (
            <p className="text-body-sm text-ink-soft tabular-nums">
              <span className="md:hidden">{total ? formatInr(total) : formatInr(unit)}</span>
              <span className="hidden md:inline">{formatInr(unit)}</span>
            </p>
          )}
          <button type="button" onClick={() => cartStore.remove(line.key)} aria-label={`Remove ${line.name}`} className="-ml-1 inline-flex min-h-11 items-center self-start rounded-sm px-1 text-body-sm font-semibold text-error hover:underline md:hidden">
            Remove
          </button>
        </div>
        <QuantitySelector
          value={line.quantity}
          max={MAX_QUANTITY}
          onChange={(q) => cartStore.setQuantity(line.key, q)}
          label={`Quantity of ${line.name}`}
          disabled={!!issue}
        />
      </div>
      {issue ? <p className="text-caption font-semibold text-error md:hidden">{quoted?.issueMessage}</p> : null}
      <div className="hidden min-w-0 md:flex md:w-auto md:flex-col md:items-end">
        <span className="money w-28 text-right text-price text-ink lining-nums">{total ? formatInr(total) : "—"}</span>
        {issue ? <span className="max-w-56 text-right text-caption font-semibold text-error">{quoted?.issueMessage}</span> : null}
      </div>
      <button
        type="button"
        onClick={() => cartStore.remove(line.key)}
        aria-label={`Remove ${line.name}`}
        className="hidden size-10 shrink-0 items-center justify-center rounded-full text-error hover:bg-error-bg md:inline-flex"
      >
        <TrashIcon size={20} />
      </button>
    </li>
  );
}

function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Calculating your bill">
      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-5" />)}
    </div>
  );
}

function ChargesNote() {
  return <p className="mt-2 text-caption text-muted">Prices are confirmed by the restaurant at checkout. GST and packaging apply only where the restaurant has set them.</p>;
}
