package in.caffinogrand.api.bookings.domain;

import in.caffinogrand.api.common.persistence.AppendOnlyEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * Allocation of one restaurant table to a booking (a booking can use several tables).
 *
 * <p>bookingStatus, startsAt and endsAt are copies of the booking's values. They are written once
 * on insert (taken from the booking at persist time); afterwards PostgreSQL keeps them identical
 * through the composite foreign key fk_tbt_booking_sync (ON UPDATE CASCADE). The in-memory copy can
 * be stale after the booking changes, so read the booking's own fields instead.
 */
@Getter
@NoArgsConstructor
@Entity
@Table(name = "table_booking_tables")
public class TableBookingTable extends AppendOnlyEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false, updatable = false)
    private TableBooking booking;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "table_id", nullable = false, updatable = false)
    private RestaurantTable table;

    @Enumerated(EnumType.STRING)
    @Column(name = "booking_status", nullable = false, length = 20, updatable = false)
    private TableBookingStatus bookingStatus;

    @Column(name = "starts_at", nullable = false, updatable = false)
    private Instant startsAt;

    @Column(name = "ends_at", nullable = false, updatable = false)
    private Instant endsAt;

    TableBookingTable(TableBooking booking, RestaurantTable table) {
        this.booking = booking;
        this.table = table;
    }

    @PrePersist
    void copyBookingWindow() {
        this.bookingStatus = booking.getStatus();
        this.startsAt = booking.getStartsAt();
        this.endsAt = booking.getEndsAt();
    }
}
