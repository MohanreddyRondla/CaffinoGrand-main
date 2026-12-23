package in.caffinogrand.api.orders.domain;

/**
 * Payment state of an order, kept separate from {@link OrderStatus}. The database refuses PAID,
 * PARTIALLY_REFUNDED and REFUNDED unless a captured payment row exists for the order.
 */
public enum OrderPaymentStatus { UNPAID, AUTHORIZED, PAID, PARTIALLY_REFUNDED, REFUNDED, FAILED }
