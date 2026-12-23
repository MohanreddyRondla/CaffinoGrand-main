package in.caffinogrand.api.payments.domain;

/**
 * Why a refund exists.
 * <ul>
 *   <li>STAFF: an owner or manager refunded part or all of a payment (reason required).</li>
 *   <li>ORDER_REJECTED: the restaurant rejected a paid online order (full refund, approved design).</li>
 *   <li>LATE_PAYMENT: money arrived after the order had already been closed (full refund).</li>
 *   <li>PROVIDER: a refund made outside this app (Razorpay Dashboard), recorded so totals stay correct.</li>
 * </ul>
 */
public enum RefundSource { STAFF, ORDER_REJECTED, LATE_PAYMENT, PROVIDER }
