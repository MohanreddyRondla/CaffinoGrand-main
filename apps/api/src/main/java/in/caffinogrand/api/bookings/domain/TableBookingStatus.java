package in.caffinogrand.api.bookings.domain;

import java.util.EnumSet;
import java.util.Set;

/**
 * Table booking lifecycle (hybrid: instant CONFIRMED, or PENDING_APPROVAL first).
 *
 * <p>Only {@link #BLOCKING} statuses hold a table. The database enforces this with the
 * EXCLUDE constraint ex_tbt_no_overlap; keep the two lists identical.
 */
public enum TableBookingStatus {
    PENDING_APPROVAL,
    CONFIRMED,
    SEATED,
    /** Guests left. The table is released even if the booked window has not ended. */
    COMPLETED,
    CANCELLED,
    DECLINED,
    NO_SHOW;

    public static final Set<TableBookingStatus> BLOCKING = EnumSet.of(CONFIRMED, SEATED);
    public static final Set<TableBookingStatus> ACTIVE = EnumSet.of(PENDING_APPROVAL, CONFIRMED, SEATED);

    public boolean blocksTable() {
        return BLOCKING.contains(this);
    }
}
