"use client";

import Link from "next/link";
import { useCallback, useState, type ReactNode } from "react";
import { SessionGate } from "@/components/auth/SessionGate";
import { MobileAppBar } from "@/components/layout/CustomerHeader";
import { ChargesList } from "@/components/orders/ChargesList";
import { OnlinePaymentPanel } from "@/components/orders/OnlinePaymentPanel";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AlertIcon, CardIcon, CarIcon, BagIcon, CheckCircleIcon, CheckIcon, ClockIcon, KeyIcon, MapPinIcon, PhoneIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { useRestaurant } from "@/hooks/useSiteData";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { FULFILMENT_LABEL, orderingApi, paymentLabel, VEHICLE_LABEL, type CustomerOrder, type TimelineStep } from "@/lib/orders";
import { useOrderUpdates } from "@/lib/realtime";
import { formatAddress } from "@/lib/restaurant";
import { statusInfo } from "@/lib/status";

const HEADLINE: Record<string, string> = {
  PLACED: "Order placed!",
  ACCEPTED: "Order accepted!",
  PREPARING: "We're preparing your food",
  READY: "Your order is ready!",
  COMPLETED: "Enjoy your meal!",
  REJECTED: "Order declined",
  CANCELLED: "Order cancelled",
  PENDING_PAYMENT: "Waiting for payment",
};

export function OrderTrackingView({ orderNumber }: { orderNumber: number }) {
  const load = useCallback(() => orderingApi.order(orderNumber), [orderNumber]);
  return (
    <>
      <MobileAppBar title={`Order #${orderNumber}`} backHref="/account/orders" />
      <SessionGate load={load} loginPath="/login">
        {(order) => <Tracking initial={order} />}
      </SessionGate>
    </>
  );
}

/**
 * Order tracking (Order Tracking – Desktop / Mobile): status timeline with times, pickup details,
 * "I've arrived" for drive-in once ready, call restaurant. Added (not in the designs): the pickup
 * code to show at the counter, the order's items and bill, and cancel while the kitchen has not
 * accepted. Updates live over the WebSocket; polls the API as a fallback.
 */
function Tracking({ initial }: { initial: CustomerOrder }) {
  const [order, setOrder] = useState(initial);
  // Checkout sends online orders here with ?pay=1 to open Razorpay straight away.
  const [autoPay] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("pay") === "1");
  const [busy, setBusy] = useState<"arrived" | "cancel" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const toast = useToast();
  const restaurant = useRestaurant();
  const n = order.orderNumber;

  const reload = useCallback(() => {
    orderingApi.order(n).then(setOrder, () => undefined);
  }, [n]);
  const live = !["COMPLETED", "REJECTED", "CANCELLED"].includes(order.status);
  useOrderUpdates((u) => u.orderNumber === n && reload(), reload, { enabled: live });

  const status = statusInfo("order", order.status, "customer");
  const address = formatAddress(restaurant);
  const phone = restaurant?.phone ?? null;
  const pickup = order.pickup;
  const driveIn = order.fulfilmentType === "DRIVE_IN";
  const arrived = !!pickup?.customerArrivedAt;
  const stopped = order.status === "REJECTED" || order.status === "CANCELLED";
  const awaitingPayment = order.status === "PENDING_PAYMENT";
  const paymentFailed = awaitingPayment && order.online?.state === "FAILED";
  const ready = order.status === "READY";
  // Hero tone follows the state: neutral when stopped, amber while payment is outstanding, green otherwise.
  const hero = stopped ? "stopped" : awaitingPayment ? "payment" : "ok";
  const headline = paymentFailed ? "Payment didn't go through" : HEADLINE[order.status] ?? "Your order";
  // "I've arrived" helper only while it still applies: drive-in, live, not yet arrived and not yet enabled.
  const showArrivalHint = driveIn && live && !arrived && !order.canNotifyArrival;

  const notifyArrival = async () => {
    setBusy("arrived");
    try {
      setOrder(await orderingApi.arrived(n));
      toast.show("We've let the team know you're here.");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setBusy(null);
    }
  };
  const cancel = async () => {
    setBusy("cancel");
    try {
      setOrder(await orderingApi.cancel(n));
      setConfirmCancel(false);
      toast.show(`Order #${n} has been cancelled.`);
    } catch (e) {
      toast.show((e as ApiError).message, "error");
      setConfirmCancel(false);
      reload();
    } finally {
      setBusy(null);
    }
  };

  const arrivedButton = driveIn && !stopped && order.status !== "COMPLETED" ? (
    arrived ? (
      // A success state, not a disabled button: the team has been told.
      <p role="status" className="flex h-12 items-center justify-center gap-2 rounded-md bg-success-bg px-4 text-body font-semibold text-success-ink">
        <CheckCircleIcon size={20} className="shrink-0 text-success" />
        Arrival noted{pickup?.customerArrivedAt ? ` · ${formatTime(pickup.customerArrivedAt)}` : ""}
      </p>
    ) : (
      <Button fullWidth arrow loading={busy === "arrived"} disabled={!order.canNotifyArrival} onClick={notifyArrival}>
        I&apos;ve arrived
      </Button>
    )
  ) : null;
  const callButton = phone ? (
    <ButtonLink href={`tel:${phone}`} variant="outline" fullWidth iconRight={<PhoneIcon size={18} />}>Call restaurant</ButtonLink>
  ) : null;

  const pickupCode = order.handoverCode ? (
    <section aria-labelledby="pickup-code" className="flex flex-col items-start gap-3 rounded-xl border-2 border-brand-gold bg-brand-gold-soft p-4 md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex items-start gap-3">
        <KeyIcon size={24} className="mt-1 shrink-0 text-ink" />
        <div>
          <h2 id="pickup-code" className="text-body font-semibold text-ink">Your pickup code</h2>
          <p className="text-body-sm text-ink-soft">Show this code {driveIn ? "to our staff at your car" : "at the counter"} to collect your order. Keep it private.</p>
        </div>
      </div>
      <p className="text-h2 font-bold tracking-[0.3em] text-ink tabular-nums lining-nums" aria-label={`Pickup code ${order.handoverCode.split("").join(" ")}`} data-testid="pickup-code">
        {order.handoverCode}
      </p>
    </section>
  ) : null;

  return (
    <div className="flex flex-col pb-28 md:pb-0">
      <section className={cn("text-center transition-colors duration-200", hero === "stopped" ? "bg-cream" : hero === "payment" ? "bg-warning-bg" : "bg-brand-green-soft")}>
        <div className="container-page flex flex-col items-center gap-2 py-8 md:gap-3 md:py-12">
          <span className={cn("inline-flex size-12 items-center justify-center rounded-full transition-colors duration-200 md:size-16",
            hero === "stopped" ? "bg-white text-grey"
              : hero === "payment" ? "border-2 border-warning bg-white text-warning"
                : "border-2 border-brand-green text-brand-green md:border-0 md:bg-brand-green md:text-white")}>
            {hero === "stopped" ? <AlertIcon size={28} /> : paymentFailed ? <AlertIcon size={28} /> : awaitingPayment ? <ClockIcon size={28} /> : <CheckIcon size={28} />}
          </span>
          <h1 className="font-display text-h2 font-bold text-ink md:text-h1">{headline}</h1>
          <p className="text-body-sm text-ink-soft md:text-body">
            <span className="font-semibold text-ink">Order #{n}</span>{order.placedAt ? <span aria-hidden="true"> · </span> : null}
            {order.placedAt ? `Placed at ${formatTime(order.placedAt)} · ${formatDate(order.placedAt)}` : null}
          </p>
        </div>
      </section>

      <div className="container-page grid gap-4 py-4 md:gap-8 md:py-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 md:gap-8">
          {/* When the order is ready, the code the customer needs comes first. */}
          {ready ? pickupCode : null}
          <OnlinePaymentPanel order={order} autoStart={autoPay} onChanged={setOrder} />
          <section aria-labelledby="order-status" className="rounded-xl border border-line bg-white p-4 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 id="order-status" className="font-display text-h4 font-bold text-ink">Order status</h2>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
            {order.estimatedReadyAt && live ? (
              <p className="mt-2 text-body-sm text-ink-soft">
                {order.scheduledFor ? "Pickup slot" : "Estimated ready at"} {formatTime(order.estimatedReadyAt)}
              </p>
            ) : null}
            {order.cancellationReason && stopped ? <p className="mt-2 text-body-sm text-ink-soft">Reason: {order.cancellationReason}</p> : null}
            <Timeline steps={order.timeline} />
          </section>

          {!ready ? pickupCode : null}

          <section aria-labelledby="order-items" className="rounded-xl border border-line bg-white p-4 md:p-6">
            <h2 id="order-items" className="mb-4 font-display text-h4 font-bold text-ink">Order details</h2>
            <ul className="mb-5 flex flex-col gap-3">
              {order.items.map((i, idx) => (
                <li key={idx} className="flex justify-between gap-4 text-body-sm">
                  <span className="min-w-0">
                    <span className="text-ink">{i.quantity}× {i.name}</span>
                    {i.options.length ? <span className="block text-caption text-muted">{i.options.join(" · ")}</span> : null}
                    {i.note ? <span className="block text-caption text-muted">Note: {i.note}</span> : null}
                  </span>
                  <span className="shrink-0 text-ink tabular-nums">{formatInr(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
            {order.kitchenNote ? <p className="mb-4 text-body-sm text-warning-ink">Kitchen note: {order.kitchenNote}</p> : null}
            <ChargesList charges={order.charges} couponCode={order.couponCode} totalLabel={order.paymentStatus === "PAID" ? "Total paid" : "Total"} />
          </section>
        </div>

        <aside aria-labelledby="pickup-details" className="flex flex-col gap-4 rounded-xl border border-line bg-white p-4 md:p-6 lg:sticky lg:top-28">
          <h2 id="pickup-details" className="font-display text-h4 font-bold text-ink">Pickup details</h2>
          <dl className="flex flex-col gap-4">
            <Detail icon={driveIn ? <CarIcon size={20} /> : <BagIcon size={20} />} label="Method">
              {FULFILMENT_LABEL[order.fulfilmentType]}
              {driveIn && pickup?.vehicleNumber ? ` · ${pickup.vehicleNumber}` : ""}
              {driveIn && pickup?.vehicleType ? <span className="block text-caption text-muted">{VEHICLE_LABEL[pickup.vehicleType]}{pickup.vehicleDescription ? ` · ${pickup.vehicleDescription}` : ""}</span> : null}
            </Detail>
            <Detail icon={<ClockIcon size={20} />} label="Pickup time">
              {pickup?.slotStart ? `${formatTime(pickup.slotStart)}${pickup.slotEnd ? ` – ${formatTime(pickup.slotEnd)}` : ""} · ${formatDate(pickup.slotStart)}` : "As soon as possible"}
            </Detail>
            {address ? <Detail icon={<MapPinIcon size={20} />} label="Pickup point">{address}</Detail> : null}
            <Detail icon={<CardIcon size={20} />} label="Payment">{paymentLabel(order.paymentMethod, order.paymentStatus)} · {formatInr(order.charges.total)}</Detail>
            {arrived ? <Detail icon={<CarIcon size={20} />} label="Arrived">{formatTime(pickup!.customerArrivedAt!)}</Detail> : null}
          </dl>
          <div className="hidden flex-col gap-3 md:flex">
            {arrivedButton}
            {showArrivalHint ? <p className="text-caption text-muted">Enabled when your order is ready. Staff will bring it to your car.</p> : null}
            {callButton}
          </div>
          {order.canCancel ? (
            <button type="button" onClick={() => setConfirmCancel(true)} className="self-start text-body-sm font-semibold text-error hover:underline">
              Cancel order
            </button>
          ) : null}
        </aside>

        <div className="flex flex-col gap-3 md:hidden">
          {showArrivalHint ? (
            <p className="flex items-start gap-3 rounded-md bg-cream px-4 py-3 text-caption text-ink-soft">
              <CarIcon size={18} className="shrink-0 text-brand-green" />
              &ldquo;I&apos;ve arrived&rdquo; is enabled when your order is ready. Staff will bring it to your car.
            </p>
          ) : null}
          <ButtonLink href="/" variant="outline" arrow fullWidth>Back to Home</ButtonLink>
        </div>
      </div>

      {(arrivedButton || callButton) ? (
        <div data-sticky-actions className="fixed inset-x-0 bottom-0 z-(--z-sticky) flex gap-3 border-t border-line bg-white px-4 pt-3 pb-safe-bar md:hidden">
          {callButton ? <div className="flex-1">{callButton}</div> : null}
          {arrivedButton ? <div className="flex-1">{arrivedButton}</div> : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmCancel}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={cancel}
        title={`Cancel order #${n}?`}
        description="The kitchen has not started on it yet. This cannot be undone."
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        tone="danger"
        busy={busy === "cancel"}
      />
      <p className="sr-only" aria-live="polite">{status.label}</p>
      <Link href="/account/orders" className="sr-only">All my orders</Link>
    </div>
  );
}

function Detail({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="flex items-center gap-3 text-caption text-muted"><span aria-hidden="true" className="text-brand-green">{icon}</span>{label}</dt>
      <dd className="pl-8 text-body-sm text-ink">{children}</dd>
    </div>
  );
}

function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="mt-5 flex flex-col">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const done = s.state === "DONE";
        const current = s.state === "CURRENT";
        const failed = current && (s.key === "REJECTED" || s.key === "CANCELLED");
        // Reaching "Ready" (or "Picked up") is an outcome, so it shows as done rather than "in progress".
        const reached = current && (s.key === "READY" || s.key === "COMPLETED");
        return (
          <li key={s.key} className="relative flex gap-4 pb-6 last:pb-0" aria-current={current ? "step" : undefined}>
            {!last ? <span aria-hidden="true" className={cn("absolute top-8 left-[15px] h-[calc(100%-2rem)] w-0.5 transition-colors duration-200", done ? "bg-brand-green" : "bg-line")} /> : null}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-[1] inline-flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-200",
                (done || reached) && "border-brand-green bg-brand-green text-white",
                current && !failed && !reached && "border-brand-gold bg-brand-gold text-ink",
                failed && "border-error bg-error-bg text-error",
                !done && !current && "border-grey/60 bg-cream",
              )}
            >
              {done || reached ? <CheckIcon size={16} /> : current ? failed ? <AlertIcon size={16} /> : <ClockIcon size={16} /> : null}
            </span>
            <div className="flex flex-col pt-1">
              <span className={cn("text-body font-semibold", done || current ? "text-ink" : "text-muted", s.state === "SKIPPED" && "line-through decoration-grey/50")}>{s.label}</span>
              <span className="text-caption text-muted">
                {s.at ? `${formatTime(s.at)}` : s.state === "SKIPPED" ? "Not reached" : reached ? "Now" : current ? "In progress" : "Pending"}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
