package in.caffinogrand.api.orders.domain;

import java.util.EnumSet;
import java.util.Set;

/**
 * Kitchen / pickup flow (admin Orders board: New → Preparing → Ready → Picked up).
 * Independent of {@link OrderPaymentStatus}.
 */
public enum OrderStatus {
    /** Online payment started; not visible to the kitchen until the payment is verified. */
    PENDING_PAYMENT,
    /** "New" column. */
    PLACED,
    ACCEPTED,
    PREPARING,
    READY,
    /** Handed over / picked up. */
    COMPLETED,
    REJECTED,
    CANCELLED;

    public static final Set<OrderStatus> ACTIVE = EnumSet.of(PLACED, ACCEPTED, PREPARING, READY);

    public boolean isTerminal() {
        return this == COMPLETED || this == REJECTED || this == CANCELLED;
    }
}
