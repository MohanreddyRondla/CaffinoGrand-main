package in.caffinogrand.api.orders.realtime;

import java.util.UUID;

/**
 * Change notification for one order. Carries no personal data: clients re-read the order through
 * the REST API, which applies the normal ownership and permission checks.
 *
 * @param kind CREATED, STATUS_CHANGED, PAYMENT_CHANGED or ARRIVED
 */
public record OrderEvent(String kind, UUID orderId, long orderNumber, UUID customerId, String status, String paymentStatus) {
}
