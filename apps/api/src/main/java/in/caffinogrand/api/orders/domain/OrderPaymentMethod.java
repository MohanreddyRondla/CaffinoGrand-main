package in.caffinogrand.api.orders.domain;

/**
 * ONLINE = Razorpay (UPI, cards, net banking). PAY_AT_PICKUP = cash or UPI at the counter.
 * COD only applies to delivery and is disabled in settings at launch.
 */
public enum OrderPaymentMethod { ONLINE, PAY_AT_PICKUP, COD }
