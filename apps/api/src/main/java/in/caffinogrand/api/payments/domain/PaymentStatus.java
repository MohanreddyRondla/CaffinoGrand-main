package in.caffinogrand.api.payments.domain;

import java.util.EnumSet;
import java.util.Set;

/**
 * Payment attempt status. Only server-verified events (signature-checked callback, webhook or
 * reconciliation) may move a Razorpay payment to AUTHORIZED or CAPTURED.
 */
public enum PaymentStatus {
    CREATED, AUTHORIZED, CAPTURED, FAILED, CANCELLED, PARTIALLY_REFUNDED, REFUNDED;

    /** Money has been received. */
    public static final Set<PaymentStatus> CAPTURED_STATES = EnumSet.of(CAPTURED, PARTIALLY_REFUNDED, REFUNDED);
}
