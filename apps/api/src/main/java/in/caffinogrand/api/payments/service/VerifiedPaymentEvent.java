package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.payments.domain.PaymentEventSource;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Objects;

/**
 * A provider event that the server has already authenticated (signature-checked callback, signed
 * webhook, or a reconciliation read from the provider API). Unverified input can never be turned
 * into one of these: the constructor refuses {@code signatureVerified = false}.
 *
 * @param type     AUTHORIZED, CAPTURED or FAILED
 * @param amount   amount reported by the provider (rupees)
 */
public record VerifiedPaymentEvent(String providerOrderId, String providerPaymentId, Type type, BigDecimal amount,
                                   String providerMethod, String errorCode, String errorDescription,
                                   PaymentEventSource source, boolean signatureVerified, Instant occurredAt) {

    public enum Type { AUTHORIZED, CAPTURED, FAILED }

    public VerifiedPaymentEvent {
        Objects.requireNonNull(providerOrderId, "providerOrderId");
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(source, "source");
        Objects.requireNonNull(occurredAt, "occurredAt");
        if (!signatureVerified) {
            throw new IllegalArgumentException("Only signature-verified payment events can be processed");
        }
        if (source == PaymentEventSource.STAFF) {
            throw new IllegalArgumentException("Counter payments are recorded by CounterPaymentService");
        }
    }
}
