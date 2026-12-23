package in.caffinogrand.api.payments.service;

import java.time.Instant;

/**
 * A refund as reported by the provider.
 *
 * @param status  pending, processed or failed
 * @param receipt our reference ("rf_" + refund id without dashes), when the refund was created by this app
 */
public record ProviderRefund(String id, String paymentId, long amountPaise, String status, String receipt, Instant createdAt) {
}
