import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentPanel } from "@/app/admin/payments/PaymentPanel";
import { HallPaymentSection } from "@/components/booking/HallPaymentSection";
import { OnlinePaymentPanel } from "@/components/orders/OnlinePaymentPanel";
import type { StaffProfile } from "@/lib/auth";
import type { Charges, CustomerOrder } from "@/lib/orders";
import { hallApi, type CustomerEnquiry } from "@/lib/party-hall";
import { paymentsApi, RAZORPAY_CHECKOUT_SRC, staffPaymentsApi, type CheckoutSession, type OrderPaymentInfo, type PaymentDetail } from "@/lib/payments";
import { visibleAdminNav } from "@/lib/permissions";
import { renderWithProviders } from "@/test/render";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/" }));

const charges = (total = "160.00"): Charges => ({
  subtotal: total, discountAmount: "0.00", taxRatePercent: null, taxIncluded: false, taxAmount: "0.00",
  taxIncludedAmount: null, packagingConfigured: false, packagingAmount: "0.00", total, currency: "INR",
});

const online = (over: Partial<OrderPaymentInfo> = {}): OrderPaymentInfo => ({
  state: "AWAITING", canPay: true, payBy: "2026-11-12T10:15:00Z", failureReason: null, method: null, testMode: true, refunds: [], ...over,
});

const order = (over: Partial<CustomerOrder> = {}): CustomerOrder => ({
  orderNumber: 7, status: "PENDING_PAYMENT", paymentStatus: "UNPAID", paymentMethod: "ONLINE", fulfilmentType: "SELF_PICKUP",
  customerName: "Asha Rao", items: [], charges: charges(), couponCode: null, kitchenNote: null, placedAt: null, scheduledFor: null,
  estimatedReadyAt: null, cancelledAt: null, cancellationReason: null, pickup: null, timeline: [], handoverCode: null,
  canCancel: true, canNotifyArrival: false, online: online(), ...over,
});

const session: CheckoutSession = {
  provider: "RAZORPAY", mode: "TEST", keyId: "rzp_test_public", providerOrderId: "order_T1", amountPaise: 16000, amount: "160.00",
  currency: "INR", name: "Caffino Grand", description: "Order #7", prefill: { name: "Asha Rao", contact: "+919876543210", email: null },
  allowWallets: false, expiresAt: "2026-11-12T10:15:00Z",
};

/** Stand-in for Razorpay Checkout: records the options and completes, fails or is closed by the "customer". */
let checkoutOptions: Record<string, unknown> | null = null;
const closeSpy = vi.fn();
function installFakeCheckout(outcome: "success" | "dismiss" | "fail" | "stay-open") {
  checkoutOptions = null;
  window.Razorpay = class {
    private failed?: (r: unknown) => void;
    constructor(private options: Record<string, unknown>) {
      checkoutOptions = options;
    }
    on(_event: string, cb: (r: unknown) => void) {
      this.failed = cb;
    }
    open() {
      const o = this.options as { handler: (r: unknown) => void; modal: { ondismiss: () => void } };
      if (outcome === "success") o.handler({ razorpay_order_id: "order_T1", razorpay_payment_id: "pay_T1", razorpay_signature: "abc123" });
      else if (outcome === "fail") {
        this.failed?.({ error: { description: "Card declined by bank" } });
        o.modal.ondismiss();
      } else if (outcome === "dismiss") o.modal.ondismiss();
      // "stay-open": the customer leaves Checkout open (stale-amount test).
    }
    close() {
      closeSpy();
      (this.options as { modal: { ondismiss: () => void } }).modal.ondismiss();
    }
  } as unknown as NonNullable<typeof window.Razorpay>;
}

beforeEach(() => {
  vi.restoreAllMocks();
});
afterEach(() => {
  delete window.Razorpay;
});

describe("customer order payment", () => {
  it("pays through Checkout and shows paid only after the API confirms it", async () => {
    installFakeCheckout("success");
    vi.spyOn(paymentsApi, "orderCheckout").mockResolvedValue(session);
    const verify = vi.spyOn(paymentsApi, "orderVerify").mockResolvedValue(order({ status: "PLACED", paymentStatus: "PAID", online: online({ state: "PAID", canPay: false, method: "upi" }) }));
    const changed = vi.fn();
    renderWithProviders(<OnlinePaymentPanel order={order()} onChanged={changed} />);
    expect(screen.getByText(/Test mode/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹160" }));
    await waitFor(() => expect(verify).toHaveBeenCalledWith(7, { razorpayOrderId: "order_T1", razorpayPaymentId: "pay_T1", razorpaySignature: "abc123" }));
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ paymentStatus: "PAID" }));
    // Only the public key reaches Checkout; wallets hidden unless allowed; UPI / cards / net banking stay.
    expect(checkoutOptions?.key).toBe("rzp_test_public");
    expect(JSON.stringify(checkoutOptions)).not.toMatch(/secret/i);
    const hidden = (checkoutOptions?.config as { display: { hide: { method: string }[] } }).display.hide.map((h) => h.method);
    expect(hidden).toContain("wallet");
    expect(hidden).not.toEqual(expect.arrayContaining(["upi", "card", "netbanking"]));
  });

  it("explains a failed attempt and offers a retry; nothing is claimed as paid", async () => {
    installFakeCheckout("fail");
    vi.spyOn(paymentsApi, "orderCheckout").mockResolvedValue(session);
    const verify = vi.spyOn(paymentsApi, "orderVerify");
    const { orderingApi } = await import("@/lib/orders");
    vi.spyOn(orderingApi, "order").mockResolvedValue(order({ paymentStatus: "FAILED", online: online({ state: "FAILED", failureReason: "Card declined by bank" }) }));
    renderWithProviders(<OnlinePaymentPanel order={order()} onChanged={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Pay ₹160" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No money was taken for this attempt. You can try again.");
    expect(verify).not.toHaveBeenCalled();
  });

  it("shows failed, confirming, expired and refunded states", () => {
    const { rerender } = renderWithProviders(<OnlinePaymentPanel order={order({ online: online({ state: "FAILED", failureReason: "Payment declined" }) })} onChanged={() => undefined} />);
    expect(screen.getByText("Payment declined")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try payment again" })).toBeInTheDocument();

    rerender(<OnlinePaymentPanel order={order({ online: online({ state: "PROCESSING", canPay: false }) })} onChanged={() => undefined} />);
    expect(screen.getByText(/being confirmed/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<OnlinePaymentPanel order={order({ status: "CANCELLED", online: online({ state: "EXPIRED", canPay: false }) })} onChanged={() => undefined} />);
    expect(screen.getByText(/refunded automatically/)).toBeInTheDocument();

    rerender(<OnlinePaymentPanel order={order({ status: "REJECTED", online: online({ state: "REFUNDED", canPay: false, method: "upi",
      refunds: [{ amount: "160.00", status: "PROCESSED", requestedAt: "2026-11-12T10:00:00Z", processedAt: "2026-11-12T10:01:00Z" }] }) })} onChanged={() => undefined} />);
    expect(screen.getByText(/paid online by UPI/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Refunds" })).toHaveTextContent("Refunded");
    expect(document.body.textContent).not.toMatch(/within \d+ (hours|days)/);
  });

  it("pay-at-pickup orders have no online payment panel", () => {
    const { container } = renderWithProviders(<OnlinePaymentPanel order={order({ paymentMethod: "PAY_AT_PICKUP", online: null })} onChanged={() => undefined} />);
    expect(container.querySelector("section")).toBeNull();
  });

  it("loads Checkout only from Razorpay", () => {
    expect(RAZORPAY_CHECKOUT_SRC).toBe("https://checkout.razorpay.com/v1/checkout.js");
  });
});

describe("party hall payment", () => {
  const enquiry = (over: Partial<CustomerEnquiry> = {}): CustomerEnquiry => ({
    enquiryNumber: 9, status: "QUOTED", eventType: "BIRTHDAY", eventDate: "2026-11-20", startsAt: "2026-11-20T13:30:00Z",
    endsAt: "2026-11-20T17:30:00Z", guestCount: 40, packageName: null, packagePricePerPerson: null, estimate: null, budgetPerPerson: null,
    contactName: "Asha Rao", contactPhone: "+919876543210", contactEmail: null, requirements: null,
    quotation: { quotedAmount: "40000.00", advanceRequired: "10000.00", advancePaid: "0.00", note: null, sentAt: null, holdExpiresAt: null },
    lostReason: null, cancellationPolicy: null, canWithdraw: true, timeline: [],
    online: { available: true, kind: "ADVANCE", amountDue: "10000.00", processing: false, testMode: true }, payments: [], ...over,
  } as CustomerEnquiry);

  it("pays the advance online and says staff confirm the booking", async () => {
    installFakeCheckout("success");
    vi.spyOn(paymentsApi, "hallCheckout").mockResolvedValue({ ...session, description: "Party hall advance", expiresAt: null, amountPaise: 1000000 });
    const verify = vi.spyOn(paymentsApi, "hallVerify").mockResolvedValue(enquiry({
      online: null, payments: [{ kind: "ADVANCE", method: "RAZORPAY", status: "RECEIVED", amount: "10000.00", refundedAmount: "0.00", receivedAt: "2026-11-12T10:00:00Z" }],
    }));
    const changed = vi.fn();
    renderWithProviders(<HallPaymentSection enquiry={enquiry()} onChanged={changed} />);
    expect(screen.getByText(/Our team confirms your booking once the full advance is received/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pay advance ₹10,000" }));
    await waitFor(() => expect(verify).toHaveBeenCalled());
    expect(paymentsApi.hallCheckout).toHaveBeenCalledWith(9, "ADVANCE");
    expect(changed).toHaveBeenCalled();
  });

  it("closes an open Checkout when the amount due changes, so a stale amount cannot be charged", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      installFakeCheckout("stay-open");
      closeSpy.mockClear();
      vi.spyOn(paymentsApi, "hallCheckout").mockResolvedValue({ ...session, amount: "10000.00", amountPaise: 1000000, expiresAt: null });
      const verify = vi.spyOn(paymentsApi, "hallVerify");
      // Staff record ₹4,000 cash while the customer is on the payment screen.
      vi.spyOn(hallApi, "get").mockResolvedValue(enquiry({ online: { available: true, kind: "ADVANCE", amountDue: "6000.00", processing: false, testMode: true } }));
      const changed = vi.fn();
      renderWithProviders(<HallPaymentSection enquiry={enquiry()} onChanged={changed} />);
      await userEvent.click(screen.getByRole("button", { name: "Pay advance ₹10,000" }));
      await waitFor(() => expect(checkoutOptions).not.toBeNull());
      await vi.advanceTimersByTimeAsync(8500);
      expect(await screen.findByRole("alert")).toHaveTextContent("The amount due has changed to ₹6,000");
      expect(screen.getByRole("alert")).toHaveTextContent("nothing was charged");
      expect(closeSpy).toHaveBeenCalled();
      expect(verify).not.toHaveBeenCalled();
      expect(changed).toHaveBeenCalledWith(expect.objectContaining({ online: expect.objectContaining({ amountDue: "6000.00" }) }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers the balance once confirmed and lists received payments", () => {
    renderWithProviders(<HallPaymentSection enquiry={enquiry({ status: "CONFIRMED",
      online: { available: true, kind: "BALANCE", amountDue: "30000.00", processing: false, testMode: false },
      payments: [{ kind: "ADVANCE", method: "CASH", status: "RECEIVED", amount: "10000.00", refundedAmount: "0.00", receivedAt: "2026-11-12T10:00:00Z" }] })}
      onChanged={() => undefined} />);
    expect(screen.getByRole("button", { name: "Pay balance ₹30,000" })).toBeInTheDocument();
    expect(screen.getByText(/Advance · Cash/)).toBeInTheDocument();
    expect(screen.queryByText(/Test mode/)).toBeNull();
  });

  it("shows nothing when online payment is off and nothing was paid", () => {
    const { container } = renderWithProviders(<HallPaymentSection enquiry={enquiry({ online: null })} onChanged={() => undefined} />);
    expect(container.querySelector("section")).toBeNull();
  });
});

describe("admin payments", () => {
  const manager = { id: "u", email: "m@caffino.test", fullName: "M", roles: ["MANAGER"],
    permissions: ["payments.view", "payments.refund", "orders.view"] } as unknown as StaffProfile;
  const detail = (over: Partial<PaymentDetail> = {}): PaymentDetail => ({
    payment: { id: "p1", purpose: "ORDER", reference: "Order #7", orderNumber: 7, enquiryNumber: null, method: "RAZORPAY", status: "CAPTURED",
      amount: "160.00", amountRefunded: "0.00", providerOrderId: "order_T1", providerMethod: "upi", createdAt: "2026-11-12T10:00:00Z",
      capturedAt: "2026-11-12T10:01:00Z", attention: false },
    customerName: "Asha Rao", failureReason: null, refundable: "160.00", collectedBy: null,
    transactions: [{ type: "CAPTURE", status: "SUCCESS", amount: "160.00", providerPaymentId: "pay_T1", providerMethod: "upi", error: null,
      source: "WEBHOOK", signatureVerified: true, occurredAt: "2026-11-12T10:01:00Z" }],
    refunds: [], webhooks: [], allowedActions: ["RECHECK", "REFUND"], gatewayMode: "TEST", ...over,
  });

  it("refunds part of a payment with a reason and one idempotency key", async () => {
    vi.spyOn(staffPaymentsApi, "get").mockResolvedValue(detail());
    const refund = vi.spyOn(staffPaymentsApi, "refund").mockResolvedValue(detail({ refundable: "110.00" }));
    renderWithProviders(<PaymentPanel staff={manager} paymentId="p1" onChanged={() => undefined} onClose={() => undefined} />);
    await userEvent.click(await screen.findByRole("button", { name: "Refund" }));
    const amount = screen.getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "200");
    await userEvent.click(screen.getByRole("button", { name: /^Refund ₹200/ }));
    expect(await screen.findByText(/at most ₹160/)).toBeInTheDocument();
    await userEvent.clear(amount);
    await userEvent.type(amount, "50");
    await userEvent.click(screen.getByRole("button", { name: /^Refund ₹50/ }));
    expect(await screen.findByText(/Please give a reason/)).toBeInTheDocument();
    expect(refund).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Reason/), "One lassi missing");
    await userEvent.click(screen.getByRole("button", { name: /^Refund ₹50/ }));
    await waitFor(() => expect(refund).toHaveBeenCalledWith("p1", "50", "One lassi missing", expect.stringMatching(/.{16,}/)));
  }, 15_000); // types a reason and amount with userEvent: ~1.5 s alone, slower under the full parallel run

  it("a fast double click on Refund sends one request; a second dialog is a new, separate refund", async () => {
    vi.spyOn(staffPaymentsApi, "get").mockResolvedValue(detail());
    let release: (d: PaymentDetail) => void = () => undefined;
    const refund = vi.spyOn(staffPaymentsApi, "refund").mockImplementation(() => new Promise<PaymentDetail>((r) => { release = r; }));
    renderWithProviders(<PaymentPanel staff={manager} paymentId="p1" onChanged={() => undefined} onClose={() => undefined} />);
    await userEvent.click(await screen.findByRole("button", { name: "Refund" }));
    const amount = screen.getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "30");
    await userEvent.type(screen.getByLabelText(/Reason/), "Double click check");
    const send = screen.getByRole("button", { name: /^Refund ₹30/ });
    await userEvent.dblClick(send);
    await userEvent.click(send);
    expect(refund).toHaveBeenCalledTimes(1);
    const firstKey = refund.mock.calls[0][3];
    release(detail({ refundable: "130.00" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Refund ₹30/ })).toBeNull()); // dialog closed
    // Opening the dialog again starts a new refund with a new key (a deliberate second refund).
    refund.mockResolvedValue(detail({ refundable: "100.00" }));
    await userEvent.click(screen.getByRole("button", { name: "Refund" }));
    const amount2 = screen.getByLabelText(/Amount/);
    await userEvent.clear(amount2);
    await userEvent.type(amount2, "30");
    await userEvent.type(screen.getByLabelText(/Reason/), "Second refund");
    await userEvent.click(screen.getByRole("button", { name: /^Refund ₹30/ }));
    await waitFor(() => expect(refund).toHaveBeenCalledTimes(2));
    expect(refund.mock.calls[1][3]).not.toBe(firstKey);
  });

  it("shows Razorpay's sanitised reason on a failed refund", async () => {
    vi.spyOn(staffPaymentsApi, "get").mockResolvedValue(detail({
      refunds: [{ id: "r1", amount: "80.00", status: "FAILED", source: "STAFF", reason: "Test", providerRefundId: null, initiatedBy: "Mohan",
        submitAttempts: 1, failureReason: "invalid request sent", createdAt: "2026-11-12T15:29:07Z", processedAt: null,
        providerError: { httpStatus: 400, code: "BAD_REQUEST_ERROR", description: "invalid request sent", source: "business",
          step: "payment_initiation", reason: "input_validation_failed", field: "amount" } }],
    }));
    renderWithProviders(<PaymentPanel staff={manager} paymentId="p1" onChanged={() => undefined} onClose={() => undefined} />);
    expect(await screen.findByTestId("provider-error")).toHaveTextContent(
      "Razorpay: HTTP 400 · BAD_REQUEST_ERROR · source business · step payment_initiation · reason input_validation_failed · field amount");
    expect(screen.getByText("invalid request sent")).toBeInTheDocument();
  });

  it("hides refund without the permission and for counter payments", async () => {
    vi.spyOn(staffPaymentsApi, "get").mockResolvedValue(detail({ allowedActions: ["RECHECK"],
      payment: { ...detail().payment, method: "CASH", providerOrderId: null } }));
    renderWithProviders(<PaymentPanel staff={manager} paymentId="p1" onChanged={() => undefined} onClose={() => undefined} />);
    expect(await screen.findByText(/refunded at the counter/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refund" })).toBeNull();
  });

  it("shows Payments in the admin menu for owners and managers only", () => {
    expect(visibleAdminNav(["payments.view", "orders.view"]).map((i) => i.key)).toContain("payments");
    expect(visibleAdminNav(["orders.view", "orders.accept", "orders.prepare", "orders.hand_over"]).map((i) => i.key)).not.toContain("payments");
  });
});
