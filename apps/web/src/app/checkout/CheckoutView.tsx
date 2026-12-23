"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SessionGate } from "@/components/auth/SessionGate";
import { VerifiedPhone } from "@/components/auth/VerifiedPhone";
import { ChargesList } from "@/components/orders/ChargesList";
import { CouponField, couponFieldState } from "@/components/orders/CouponField";
import { MethodCards } from "@/components/orders/MethodCards";
import { useQuote } from "@/components/orders/useQuote";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormStep } from "@/components/ui/FormStep";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Input, Select } from "@/components/ui/Field";
import { BagIcon, CalendarIcon, CarIcon, CardIcon, CartIcon, ClockIcon, ReceiptIcon, ScooterIcon } from "@/components/ui/icons";
import { useRestaurant } from "@/hooks/useSiteData";
import { ApiError } from "@/lib/api";
import type { CustomerProfile } from "@/lib/auth";
import { cartStore, toInput, useHydrated } from "@/lib/cart";
import { cn } from "@/lib/cn";
import { customerApi } from "@/lib/customer-api";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { newIdempotencyKey, orderingApi, VEHICLE_LABEL, type Fulfilment, type OrderingOptions, type PlaceOrder, type VehicleType } from "@/lib/orders";
import { focusFirstProblem as focusProblem } from "@/lib/focus";
import { formatAddress } from "@/lib/restaurant";

/** Checkout needs a logged-in customer (mobile OTP); guests are sent to login and come back here. */
export function CheckoutView() {
  return (
    <div className="container-page pt-4 pb-32 md:py-10">
      <SessionGate load={customerApi.profile} loginPath="/login">
        {(profile) => <Checkout profile={profile} />}
      </SessionGate>
    </div>
  );
}

type FieldErrors = Partial<Record<"customerName" | "vehicleNumber" | "vehicleType" | "kitchenNote" | "scheduledFor", string>>;

/**
 * Checkout (Checkout – Desktop / Mobile): 1 contact details, 2 pickup method (drive-in vehicle),
 * 3 pickup time, 4 payment, 5 cooking instructions, and the order summary with "Place Order".
 * Every amount comes from the server quote; the server re-checks everything when the order is placed.
 */
function Checkout({ profile }: { profile: CustomerProfile }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const restaurant = useRestaurant();
  const { cart, quote, loading: quoting, error: quoteError, refresh } = useQuote();
  const [options, setOptions] = useState<OrderingOptions | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [name, setName] = useState(profile.fullName ?? "");
  const [vehicleType, setVehicleType] = useState<VehicleType>("CAR");
  const [vehicleNumber, setVehicleNumber] = useState(profile.vehicleNumber ?? "");
  const [vehicleDescription, setVehicleDescription] = useState(profile.vehicleDescription ?? "");
  const [timeMode, setTimeMode] = useState<"ASAP" | "LATER">("ASAP");
  const [slot, setSlot] = useState<string | null>(null);
  const [payment, setPayment] = useState<"PAY_AT_PICKUP" | "ONLINE">("PAY_AT_PICKUP");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<ReactNode>(null);
  const [placing, setPlacing] = useState(false);
  const submission = useRef<{ body: string; key: string } | null>(null);

  const fulfilment = cart.fulfilment;
  const itemIds = useMemo(() => [...new Set(cart.lines.map((l) => l.menuItemId))].sort().join(","), [cart.lines]);

  useEffect(() => {
    let cancelled = false;
    orderingApi.options(itemIds ? itemIds.split(",") : []).then(
      (o) => !cancelled && (setOptions(o), setOptionsError(null)),
      (e: ApiError) => !cancelled && setOptionsError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [itemIds]);

  if (!hydrated) return <CheckoutSkeleton />;
  if (cart.lines.length === 0) {
    return (
      <EmptyState
        icon={<CartIcon />}
        title="Your cart is empty"
        description="Add dishes from the menu before checking out."
        action={<ButtonLink href="/menu" arrow>Browse the menu</ButtonLink>}
      />
    );
  }

  const pickupAvailable = (code: string) => options?.pickupMethods.find((m) => m.code === code)?.available ?? true;
  const paymentOption = (code: string) => options?.paymentMethods.find((m) => m.code === code);
  const count = cart.lines.reduce((s, l) => s + l.quantity, 0);
  const closed = options ? !options.acceptingOrders || !options.openNow : false;
  const total = quote?.charges.total ?? null;
  const address = formatAddress(restaurant);
  const canPlace = !!quote?.checkoutReady && !closed && !placing && !quoting && (timeMode === "ASAP" || !!slot);

  // After a failed Place Order, bring the first problem into view and focus it (mobile: errors otherwise
  // sit off-screen above the sticky bar).
  const focusFirstProblem = () => focusProblem("[data-checkout-form]");

  const place = async () => {
    setFormError(null);
    const next: FieldErrors = {};
    if (!name.trim()) next.customerName = "Please enter your name.";
    if (fulfilment === "DRIVE_IN" && !vehicleNumber.trim()) next.vehicleNumber = "Please enter your vehicle number so our staff can find you.";
    if (timeMode === "LATER" && !slot) next.scheduledFor = "Please choose a pickup time.";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstProblem();
      return;
    }
    if (!quote || !total) return;

    const order: PlaceOrder = {
      lines: cart.lines.map(toInput),
      customerName: name.trim(),
      fulfilmentType: fulfilment,
      vehicleType: fulfilment === "DRIVE_IN" ? vehicleType : null,
      vehicleNumber: fulfilment === "DRIVE_IN" ? vehicleNumber.trim() : null,
      vehicleDescription: fulfilment === "DRIVE_IN" && vehicleDescription.trim() ? vehicleDescription.trim() : null,
      scheduledFor: timeMode === "LATER" ? slot : null,
      paymentMethod: payment,
      kitchenNote: note.trim() || null,
      couponCode: quote.coupon?.code ?? null,
      expectedTotal: total,
    };
    // Same request → same key (a retry can never create a second order); any change → new key.
    const body = JSON.stringify(order);
    if (submission.current?.body !== body) submission.current = { body, key: newIdempotencyKey() };

    setPlacing(true);
    try {
      const placed = await orderingApi.place(order, submission.current.key);
      cartStore.clear();
      router.replace(placed.status === "PENDING_PAYMENT" ? `/orders/${placed.orderNumber}?pay=1` : `/orders/${placed.orderNumber}?placed=1`);
    } catch (e) {
      const err = e as ApiError;
      setPlacing(false);
      if (err.code === "VALIDATION_FAILED" && err.fields.length) {
        setErrors(Object.fromEntries(err.fields.map((f) => [f.field, f.message])) as FieldErrors);
        setFormError("Please check the highlighted fields.");
      } else if (err.code === "PRICE_CHANGED" || err.code === "CART_INVALID" || err.code?.startsWith("COUPON_") || err.code === "MIN_ORDER_NOT_MET") {
        refresh();
        setFormError(<>{err.message} <Link href="/cart" className="font-semibold underline">Review your cart</Link></>);
      } else if (err.code === "INVALID_PICKUP_TIME" || err.code === "SCHEDULING_UNAVAILABLE") {
        setSlot(null);
        orderingApi.options(itemIds.split(",")).then(setOptions, () => undefined);
        setErrors({ scheduledFor: err.message });
      } else {
        setFormError(err.message);
      }
      focusFirstProblem();
    }
  };

  const fulfilmentOptions = [
    { value: "SELF_PICKUP", label: "Self pickup", note: "At the counter", icon: <BagIcon size={22} />, disabled: !pickupAvailable("SELF_PICKUP") },
    { value: "DRIVE_IN", label: "Drive-in pickup", note: "Brought to your car", icon: <CarIcon size={22} />, disabled: !pickupAvailable("DRIVE_IN") },
    { value: "DELIVERY", label: "Delivery", note: "Coming soon", icon: <ScooterIcon size={22} />, disabled: true },
  ];
  const online = paymentOption("ONLINE");
  const paymentOptions = [
    { value: "ONLINE", label: "Pay online", note: online?.available ? (online.note ?? "UPI, cards, net banking") : "UPI, cards, net banking · coming soon", icon: <CardIcon size={22} />, disabled: !online?.available },
    { value: "PAY_AT_PICKUP", label: "Pay at pickup", note: "Cash or UPI at the counter", icon: <ReceiptIcon size={22} />, disabled: paymentOption("PAY_AT_PICKUP")?.available === false },
  ];
  const asapLabel = options?.asapMinutes ? `As soon as possible (~${options.asapMinutes} min)` : "As soon as possible";

  const summary = quote ? (
    <ChargesList charges={quote.charges} couponCode={quote.coupon?.code} />
  ) : (
    <div className="flex flex-col gap-3" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-5" />)}</div>
  );
  // Item lines: shown in the desktop summary and (since Step 3) in the mobile "Your order" card.
  const itemLines = (
    <ul className="flex flex-col gap-2 text-body-sm">
      {(quote?.lines ?? []).map((l) => (
        <li key={l.index} className="flex justify-between gap-3">
          <span className="min-w-0 text-ink-soft">
            {l.quantity}× {l.name}{l.portionName ? ` (${l.portionName})` : ""}
            {l.addOnNames.length ? <span className="block truncate text-caption text-muted">+ {l.addOnNames.join(", ")}</span> : null}
          </span>
          <span className="shrink-0 text-ink tabular-nums">{l.lineTotal ? formatInr(l.lineTotal) : "—"}</span>
        </li>
      ))}
    </ul>
  );
  const closedReason = options?.closedReason ?? "Online ordering is closed at the moment.";
  const agreement = (
    <p className="text-caption text-muted">
      By placing the order you agree to the <Link href="/terms" className="underline">Terms</Link> and <Link href="/refund-policy" className="underline">Refund policy</Link>.
    </p>
  );

  return (
    <div data-checkout-form className="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start xl:gap-8">
      <div className="flex min-w-0 flex-col gap-4 md:gap-6">
        {closed ? (
          <Notice tone="warning">{closedReason} Your cart is saved.</Notice>
        ) : null}
        {optionsError ? <Notice tone="error">{optionsError}</Notice> : null}

        <FormStep n={1} title="Contact details" subtitle="We use this number for your order updates." done={!!name.trim()}>
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Full name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name"
              maxLength={120} hint="Used on the pickup ticket" error={errors.customerName} required />
            <VerifiedPhone phone={profile.phone} />
          </div>
        </FormStep>

        <FormStep n={2} title="Pickup method" subtitle="Choose how you will collect your order." done={fulfilment === "SELF_PICKUP" || (fulfilment === "DRIVE_IN" && !!vehicleNumber.trim())}>
          <MethodCards name="pickup-method" legend="Pickup method" hideLegend value={fulfilment}
            onChange={(v) => cartStore.setFulfilment(v as Fulfilment)} options={fulfilmentOptions} />
          {fulfilment === "DRIVE_IN" ? (
            <div className="mt-5 flex flex-col gap-4">
              <div className="grid gap-4 md:grid-cols-[180px_1fr_1fr]">
                <Select label="Vehicle type" value={vehicleType} onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                  options={(Object.keys(VEHICLE_LABEL) as VehicleType[]).map((v) => ({ value: v, label: VEHICLE_LABEL[v] }))} error={errors.vehicleType} />
                <Input label="Vehicle number" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. TS 02 AB 1234" maxLength={20} autoComplete="off" hint="So our staff can find your car" error={errors.vehicleNumber} required />
                <Input label={vehicleType === "TWO_WHEELER" ? "Colour / model" : "Car colour / model"} value={vehicleDescription}
                  onChange={(e) => setVehicleDescription(e.target.value)} placeholder="e.g. White hatchback" maxLength={100} optional />
              </div>
              <p className="text-body-sm text-ink-soft">
                Drive-in: park in the marked pickup bay{address ? ` at ${address}` : ""} and tap &ldquo;I&apos;ve arrived&rdquo; in your order tracker.
              </p>
            </div>
          ) : null}
        </FormStep>

        <FormStep n={3} done={timeMode === "ASAP" || !!slot} title="Pickup time" subtitle={options?.schedulingAvailable ? "Slots are based on kitchen preparation time." : "We'll start preparing as soon as the kitchen accepts your order."}>
          {/* Desktop: chips (Checkout – Desktop) */}
          <div role="radiogroup" aria-label="Pickup time" className="hidden flex-wrap gap-3 md:flex">
            <TimeChip selected={timeMode === "ASAP"} onClick={() => setTimeMode("ASAP")}>{asapLabel}</TimeChip>
            <TimeChip selected={timeMode === "LATER"} disabled={!options?.schedulingAvailable} onClick={() => setTimeMode("LATER")}>
              {options?.schedulingAvailable ? "Schedule for later" : "Schedule for later · coming soon"}
            </TimeChip>
          </div>
          {/* Mobile: option cards (Checkout – Mobile) */}
          <MethodCards className="md:hidden" name="pickup-time" legend="Pickup time" hideLegend columns={2} value={timeMode}
            onChange={(v) => setTimeMode(v as "ASAP" | "LATER")}
            options={[
              { value: "ASAP", label: "As soon as possible", note: options?.asapMinutes ? `~${options.asapMinutes} min` : "Prepared after the kitchen accepts", icon: <ClockIcon size={22} /> },
              { value: "LATER", label: "Schedule for later", note: options?.schedulingAvailable ? "Pick a time slot" : "Coming soon", icon: <CalendarIcon size={22} />, disabled: !options?.schedulingAvailable },
            ]} />
          {timeMode === "LATER" && options ? (
            <SlotPicker slots={options.slots} value={slot} onChange={setSlot} error={errors.scheduledFor} />
          ) : errors.scheduledFor ? <p id="pickup-time-error" data-form-problem tabIndex={-1} className="mt-2 text-caption text-error">{errors.scheduledFor}</p> : null}
        </FormStep>

        <FormStep n={4} done title="Payment" subtitle={online?.available ? "Choose how you would like to pay." : "Pay at the counter when you collect your order. Online payment is coming soon."}>
          <MethodCards name="payment" legend="Payment" hideLegend columns={2} value={payment}
            onChange={(v) => setPayment(v as "PAY_AT_PICKUP" | "ONLINE")} options={paymentOptions} />
        </FormStep>

        <FormStep n={5} title="Cooking instructions" subtitle="Optional – the kitchen will try its best.">
          <Input label="Note for the kitchen" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. less spicy, no onion"
            maxLength={200} hint="Max 200 characters" error={errors.kitchenNote} optional />
        </FormStep>

        {/* Mobile: order summary in the flow (Checkout – Mobile) */}
        <section aria-label="Your order" className="flex flex-col gap-4 rounded-xl border border-line bg-white p-4 md:hidden">
          <h2 className="text-label font-semibold text-ink">Your order ({count} {count === 1 ? "item" : "items"})</h2>
          {itemLines}
          <CouponField {...couponFieldState(cart.couponCode, quote, quoting)} onApply={(code) => cartStore.setCoupon(code)}
            onRemove={() => cartStore.setCoupon(null)} busy={quoting && !!cart.couponCode} filledButton />
          {summary}
        </section>
        <div className="md:hidden">{agreement}</div>
        {formError ? <div className="md:hidden" data-form-problem tabIndex={-1}><Notice tone="error">{formError}</Notice></div> : null}
      </div>

      <aside aria-labelledby="order-summary" className="hidden flex-col gap-5 rounded-xl border border-line bg-white p-6 shadow-sm md:flex lg:sticky lg:top-28">
        <h2 id="order-summary" className="font-display text-h4 font-bold text-ink">Your order ({count} {count === 1 ? "item" : "items"})</h2>
        {itemLines}
        <CouponField {...couponFieldState(cart.couponCode, quote, quoting)} onApply={(code) => cartStore.setCoupon(code)}
          onRemove={() => cartStore.setCoupon(null)} busy={quoting && !!cart.couponCode} />
        {summary}
        {quote && !quote.checkoutReady ? (
          <Notice tone="error">Some items in your cart need attention. <Link href="/cart" className="font-semibold underline">Review your cart</Link></Notice>
        ) : null}
        {quoteError ? <Notice tone="error">{quoteError.message}</Notice> : null}
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        {closed ? <p id="place-closed" className="text-body-sm text-ink-soft">{closedReason}</p> : null}
        <Button fullWidth arrow loading={placing} disabled={!canPlace} onClick={place} aria-describedby={closed ? "place-closed" : undefined}>
          {total ? `Place Order · ${formatInr(total)}` : "Place Order"}
        </Button>
        {agreement}
      </aside>

      <div data-sticky-actions className="fixed inset-x-0 bottom-0 z-(--z-sticky) flex items-center gap-4 border-t border-line bg-white px-4 pt-3 pb-safe-bar md:hidden">
        <div className="flex min-w-0 flex-col">
          <span className="text-caption text-muted">{closed ? "Ordering closed" : "Total"}</span>
          <span className="money text-h4 text-ink lining-nums">{total ? formatInr(total) : "…"}</span>
        </div>
        <Button className="flex-1" arrow loading={placing} disabled={!canPlace} onClick={place} aria-describedby={closed ? "place-closed-mobile" : undefined}>Place Order</Button>
        {closed ? <span id="place-closed-mobile" className="sr-only">{closedReason}</span> : null}
      </div>
    </div>
  );
}

function TimeChip({ selected, disabled, onClick, children }: { selected: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "h-10 rounded-full border px-4 text-label font-semibold transition-colors",
        selected ? "border-brand-green bg-brand-green text-white" : "border-line bg-white text-ink hover:border-brand-green enabled:active:bg-brand-green-soft",
        disabled && "cursor-not-allowed border-line bg-cream text-grey hover:border-line",
      )}
    >
      {children}
    </button>
  );
}

function SlotPicker({ slots, value, onChange, error }: { slots: { start: string; end: string }[]; value: string | null; onChange: (v: string) => void; error?: string }) {
  if (slots.length === 0) return <p className="mt-4 text-body-sm text-ink-soft">No pickup slots are available right now. Please choose &ldquo;As soon as possible&rdquo;.</p>;
  const today = formatDate(new Date());
  return (
    <div className="mt-4 flex flex-col gap-2">
      <div role="radiogroup" aria-label="Pickup slots" aria-invalid={error ? true : undefined} aria-describedby={error ? "pickup-slot-error" : undefined} className="flex flex-wrap gap-2 md:gap-3">
        {slots.map((s) => {
          const selected = value === s.start;
          const day = formatDate(s.start);
          return (
            <button
              key={s.start}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(s.start)}
              className={cn(
                "flex min-w-[84px] flex-col items-center rounded-md border px-3 py-2 transition-colors",
                selected ? "border-brand-green bg-brand-green text-white" : "border-line bg-white text-ink hover:border-brand-green active:bg-brand-green-soft",
              )}
            >
              <span className="text-body-sm font-semibold tabular-nums">{formatTime(s.start)}</span>
              <span className={cn("text-caption", selected ? "text-white/90" : "text-ink-soft")}>{selected ? "Selected" : day === today ? "Available" : day}</span>
            </button>
          );
        })}
      </div>
      {error ? <p id="pickup-slot-error" data-form-problem tabIndex={-1} className="text-caption text-error">{error}</p> : null}
    </div>
  );
}

/** Checkout notices use the shared Alert (errors announced as alerts, the rest as status). */
function Notice({ tone, children }: { tone: "warning" | "error"; children: ReactNode }) {
  return <Alert tone={tone} role={tone === "error" ? "alert" : "status"}>{children}</Alert>;
}

function CheckoutSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]" aria-busy="true" aria-label="Loading checkout">
      <div className="flex flex-col gap-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}</div>
      <Skeleton className="hidden h-96 rounded-xl lg:block" />
    </div>
  );
}
