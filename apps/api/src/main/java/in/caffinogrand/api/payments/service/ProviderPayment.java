package in.caffinogrand.api.payments.service;

import java.time.Instant;

/**
 * A payment as reported by the provider's API or a signed webhook (never by the browser).
 *
 * @param amountPaise amount in the smallest currency unit
 * @param status      provider status: created, authorized, captured, refunded, failed
 * @param method      upi, card, netbanking, wallet … (never card details)
 */
public record ProviderPayment(String id, String orderId, long amountPaise, String currency, String status, String method,
                              String errorCode, String errorDescription, Instant createdAt) {
}
