import { api } from "./api";
import type { CustomerOrder } from "./orders";
import type { CustomerEnquiry } from "./party-hall";

/**
 * Online payments (Phase 9, Razorpay Test Mode).
 *
 * The browser only ever receives the public key id. Razorpay Checkout's result (ids + signature) is
 * handed straight to our API, which checks the signature and then asks Razorpay what really happened;
 * nothing is shown as paid until the API says so.
 */

export type CheckoutSession = {
  provider: string;
  /** "TEST" while Razorpay Test Mode keys are used: no real money moves. */
  mode: "TEST" | "LIVE" | null;
  keyId: string;
  providerOrderId: string;
  amountPaise: number;
  amount: string;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string | null; contact: string | null; email: string | null };
  allowWallets: boolean;
  /** Food orders: when the unpaid order will be cancelled. */
  expiresAt: string | null;
};

export type CheckoutResult = { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string };

export type RefundInfo = { amount: string; status: "PENDING" | "PROCESSED" | "FAILED"; requestedAt: string; processedAt: string | null };

export type OrderPaymentState = "AWAITING" | "PROCESSING" | "PAID" | "FAILED" | "EXPIRED" | "REFUNDED" | "PARTIALLY_REFUNDED";

export type OrderPaymentInfo = {
  state: OrderPaymentState;
  canPay: boolean;
  payBy: string | null;
  failureReason: string | null;
  method: string | null;
  testMode: boolean;
  refunds: RefundInfo[];
};

export type HallOnlinePayment = { available: boolean; kind: "ADVANCE" | "BALANCE"; amountDue: string; processing: boolean; testMode: boolean };
export type HallPaymentLine = { kind: "ADVANCE" | "BALANCE"; method: string; status: string; amount: string; refundedAmount: string; receivedAt: string | null };

export const paymentsApi = {
  orderCheckout: (orderNumber: number) => api<CheckoutSession>("POST", `/api/v1/customers/me/orders/${orderNumber}/payment/checkout`),
  orderVerify: (orderNumber: number, r: CheckoutResult) =>
    api<CustomerOrder>("POST", `/api/v1/customers/me/orders/${orderNumber}/payment/verify`, r),
  hallVerify: (enquiryNumber: number, r: CheckoutResult) =>
    api<CustomerEnquiry>("POST", `/api/v1/customers/me/party-hall/enquiries/${enquiryNumber}/payment/verify`, r),
  hallCheckout: (enquiryNumber: number, kind: "ADVANCE" | "BALANCE") =>
    api<CheckoutSession>("POST", `/api/v1/customers/me/party-hall/enquiries/${enquiryNumber}/payment/checkout`, { kind }),
};

// ------------------------------------------------------------------ Razorpay Checkout

/** The only script source allowed for Checkout. */
export const RAZORPAY_CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

type RazorpayResponse = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayFailure = { error?: { description?: string; reason?: string } };
type RazorpayInstance = { open: () => void; close?: () => void; on: (event: "payment.failed", cb: (r: RazorpayFailure) => void) => void };
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayCtor;
  }
}

let loading: Promise<RazorpayCtor> | null = null;

/** Loads Razorpay Checkout once, only on pages that take a payment. */
export function loadRazorpay(): Promise<RazorpayCtor> {
  if (typeof window === "undefined") return Promise.reject(new Error("Not in a browser"));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (loading) return loading;
  loading = new Promise<RazorpayCtor>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = RAZORPAY_CHECKOUT_SRC;
    s.async = true;
    s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Checkout did not load")));
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("Checkout could not be loaded"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export type CheckoutOutcome =
  | { kind: "completed"; result: CheckoutResult }
  | { kind: "dismissed" }
  | { kind: "failed"; message: string }
  /** Closed by us because the amount due changed while Checkout was open (nothing was charged). */
  | { kind: "stale"; message: string };

export type CheckoutWatch = {
  /** Called every few seconds while Checkout is open; return a message to close it (amount no longer due), else null. */
  check: () => Promise<string | null>;
  intervalMs?: number;
};

/**
 * Opens Razorpay Checkout for a session from our API. Resolves when the customer completes, closes
 * or fails the payment. UPI, cards and net banking are offered; wallets only when the API allows them.
 */
export async function openCheckout(session: CheckoutSession, watch?: CheckoutWatch): Promise<CheckoutOutcome> {
  const Razorpay = await loadRazorpay();
  const hidden = [{ method: "emi" }, { method: "paylater" }, { method: "cardless_emi" }];
  if (!session.allowWallets) hidden.push({ method: "wallet" });
  const timeout = session.expiresAt ? Math.max(60, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)) : undefined;
  return new Promise<CheckoutOutcome>((settle) => {
    let done = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const resolve = (o: CheckoutOutcome) => {
      if (done) return;
      done = true;
      if (timer) clearInterval(timer);
      settle(o);
    };
    let failure: string | null = null;
    const rzp = new Razorpay({
      key: session.keyId,
      order_id: session.providerOrderId,
      amount: session.amountPaise,
      currency: session.currency,
      name: session.name,
      description: session.description,
      image: `${window.location.origin}/brand/logo-monogram.png`,
      prefill: {
        name: session.prefill.name ?? undefined,
        contact: session.prefill.contact ?? undefined,
        email: session.prefill.email ?? undefined,
      },
      theme: { color: "#3f7256" },
      timeout,
      config: { display: { hide: hidden, preferences: { show_default_blocks: true } } },
      handler: (r: RazorpayResponse) =>
        resolve({ kind: "completed", result: { razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature } }),
      modal: {
        // A failed attempt keeps the modal open so the customer can try another method; report it on close.
        ondismiss: () => resolve(failure ? { kind: "failed", message: failure } : { kind: "dismissed" }),
      },
    });
    rzp.on("payment.failed", (r) => {
      failure = r.error?.description || "The payment did not go through.";
    });
    rzp.open();
    if (watch) {
      timer = setInterval(() => {
        watch.check().then((reason) => {
          if (!reason || done) return;
          resolve({ kind: "stale", message: reason });
          try { rzp.close?.(); } catch { /* already closed */ }
        }, () => undefined);
      }, watch.intervalMs ?? 8000);
    }
  });
}

/** "upi" → "UPI" etc. for payment method labels. */
export function providerMethodLabel(method: string | null): string | null {
  if (!method) return null;
  const labels: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet" };
  return labels[method] ?? method;
}

// ------------------------------------------------------------------ staff (payments.view / payments.refund)

export type PaymentRow = {
  id: string;
  purpose: "ORDER" | "PARTY_HALL_ADVANCE" | "PARTY_HALL_BALANCE";
  reference: string | null;
  orderNumber: number | null;
  enquiryNumber: number | null;
  method: "RAZORPAY" | "CASH" | "UPI_AT_COUNTER";
  status: string;
  amount: string;
  amountRefunded: string;
  providerOrderId: string | null;
  providerMethod: string | null;
  createdAt: string;
  capturedAt: string | null;
  /** Needs a look: authorised but not captured, refund not finished, or money held for a closed order. */
  attention: boolean;
};

export type PaymentPage = { payments: PaymentRow[]; page: number; totalPages: number; total: number };

export type TransactionLine = {
  type: string; status: string; amount: string; providerPaymentId: string | null; providerMethod: string | null;
  error: string | null; source: string; signatureVerified: boolean; occurredAt: string;
};

export type RefundLine = {
  id: string; amount: string; status: "PENDING" | "PROCESSED" | "FAILED"; source: string; reason: string; providerRefundId: string | null;
  initiatedBy: string | null; submitAttempts: number; failureReason: string | null; createdAt: string; processedAt: string | null;
  /** Sanitised provider error when Razorpay refused the refund. */
  providerError: { httpStatus?: number; code?: string; description?: string; source?: string; step?: string; reason?: string; field?: string } | null;
};

export type WebhookLine = {
  id: string; eventType: string; status: string; signatureValid: boolean; attempts: number; lastError: string | null;
  receivedAt: string; processedAt: string | null;
};

export type PaymentDetail = {
  payment: PaymentRow;
  customerName: string | null;
  failureReason: string | null;
  refundable: string;
  collectedBy: string | null;
  transactions: TransactionLine[];
  refunds: RefundLine[];
  webhooks: WebhookLine[];
  allowedActions: ("RECHECK" | "REFUND")[];
  gatewayMode: "TEST" | "LIVE" | null;
};

export type ReconciliationIssue = { type: string; message: string; paymentId: string | null; reference: string | null };

export type ReconciliationReport = {
  id: string; trigger: "SCHEDULED" | "MANUAL"; runBy: string | null; periodStart: string; periodEnd: string;
  capturedCount: number; capturedAmount: string; refundedCount: number; refundedAmount: string; failedCount: number;
  checkedCount: number; correctedCount: number; providerReachable: boolean; issues: ReconciliationIssue[]; createdAt: string;
};

export type PaymentsOverview = { available: boolean; mode: "TEST" | "LIVE" | null; latest: ReconciliationReport | null; history: ReconciliationReport[] };

export type PaymentFilter = { purpose?: "ORDER" | "PARTY_HALL" | ""; status?: string; method?: "ONLINE" | "COUNTER" | ""; from?: string; to?: string; page?: number };

export const staffPaymentsApi = {
  list: (f: PaymentFilter) => {
    const q = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => { if (v !== undefined && v !== "" && v !== null) q.set(k, String(v)); });
    const qs = q.toString();
    return api<PaymentPage>("GET", `/api/v1/admin/payments${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => api<PaymentDetail>("GET", `/api/v1/admin/payments/${id}`),
  recheck: (id: string) => api<PaymentDetail>("POST", `/api/v1/admin/payments/${id}/recheck`),
  refund: (id: string, amount: string, reason: string, idempotencyKey: string) =>
    api<PaymentDetail>("POST", `/api/v1/admin/payments/${id}/refunds`, { amount, reason }, { headers: { "Idempotency-Key": idempotencyKey } }),
  overview: () => api<PaymentsOverview>("GET", "/api/v1/admin/payments/reconciliation"),
  runReconciliation: () => api<ReconciliationReport>("POST", "/api/v1/admin/payments/reconciliation/run"),
  webhooks: () => api<WebhookLine[]>("GET", "/api/v1/admin/payments/webhooks"),
};

export const PURPOSE_LABEL: Record<string, string> = { ORDER: "Food order", PARTY_HALL_ADVANCE: "Hall advance", PARTY_HALL_BALANCE: "Hall balance" };
export const METHOD_LABEL: Record<string, string> = { RAZORPAY: "Online", CASH: "Cash", UPI_AT_COUNTER: "UPI at counter" };
export const REFUND_SOURCE_LABEL: Record<string, string> = {
  STAFF: "Staff refund", ORDER_REJECTED: "Order rejected", LATE_PAYMENT: "Paid after order closed", PROVIDER: "Razorpay Dashboard",
};
