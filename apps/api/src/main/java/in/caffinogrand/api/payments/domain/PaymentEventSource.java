package in.caffinogrand.api.payments.domain;

/**
 * Where a payment event came from. CHECKOUT_CALLBACK is the browser handing back Razorpay ids;
 * it is trusted only after server-side signature verification. STAFF is a counter collection.
 */
public enum PaymentEventSource { CHECKOUT_CALLBACK, WEBHOOK, RECONCILIATION, STAFF }
