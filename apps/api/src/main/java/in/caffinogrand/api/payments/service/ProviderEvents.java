package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.payments.domain.PaymentEventSource;

import java.math.BigDecimal;
import java.time.Instant;

/** Converts provider-reported payments into {@link VerifiedPaymentEvent}s. */
public final class ProviderEvents {

    private ProviderEvents() {
    }

    /**
     * The event implied by the payment's current provider status, or null when there is nothing to apply
     * yet ("created": the customer has not finished paying).
     */
    public static VerifiedPaymentEvent fromStatus(ProviderPayment p, PaymentEventSource source, Instant now) {
        VerifiedPaymentEvent.Type type = switch (p.status() == null ? "" : p.status()) {
            case "authorized" -> VerifiedPaymentEvent.Type.AUTHORIZED;
            // "refunded" payments were captured first; the refund itself is tracked separately.
            case "captured", "refunded" -> VerifiedPaymentEvent.Type.CAPTURED;
            case "failed" -> VerifiedPaymentEvent.Type.FAILED;
            default -> null;
        };
        return type == null ? null : of(p, type, source, now);
    }

    public static VerifiedPaymentEvent of(ProviderPayment p, VerifiedPaymentEvent.Type type, PaymentEventSource source, Instant now) {
        if (p.orderId() == null) return null;
        return new VerifiedPaymentEvent(p.orderId(), p.id(), type, rupees(p.amountPaise()), p.method(), p.errorCode(),
                p.errorDescription(), source, true, now);
    }

    public static BigDecimal rupees(long paise) {
        return paise < 0 ? null : BigDecimal.valueOf(paise).movePointLeft(2).setScale(2);
    }
}
