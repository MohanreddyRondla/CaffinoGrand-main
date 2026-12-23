package in.caffinogrand.api.partyhall.domain;

import java.util.EnumSet;
import java.util.Set;

/**
 * Party hall request lifecycle (admin design: New → Quotation sent → Confirmed / Lost).
 *
 * <ul>
 *   <li>REQUESTED: enquiry received ("New").</li>
 *   <li>QUOTED: quotation sent. Does not hold the hall yet.</li>
 *   <li>APPROVED: admin approved the date; the hall is held while the advance is awaited.</li>
 *   <li>CONFIRMED: advance received.</li>
 *   <li>COMPLETED: event took place.</li>
 *   <li>REJECTED / CANCELLED / EXPIRED ("Lost"): no longer holds anything.</li>
 * </ul>
 *
 * <p>Only {@link #BLOCKING} statuses hold the hall; the database enforces this with
 * ex_phb_no_overlap. Keep the two lists identical.
 */
public enum PartyHallBookingStatus {
    REQUESTED, QUOTED, APPROVED, CONFIRMED, COMPLETED, REJECTED, CANCELLED, EXPIRED;

    public static final Set<PartyHallBookingStatus> BLOCKING = EnumSet.of(APPROVED, CONFIRMED, COMPLETED);
    public static final Set<PartyHallBookingStatus> OPEN = EnumSet.of(REQUESTED, QUOTED, APPROVED);

    public boolean blocksHall() {
        return BLOCKING.contains(this);
    }
}
