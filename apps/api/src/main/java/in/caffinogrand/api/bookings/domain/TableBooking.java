package in.caffinogrand.api.bookings.domain;

import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Generated;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Free table reservation. The window [startsAt, endsAt) is what blocks the allocated tables; the
 * application sets endsAt = start + duration + turnover buffer (from settings).
 *
 * <p>Changing status, startsAt or endsAt is copied to the table allocations by the database
 * (ON UPDATE CASCADE). If the change would overlap another blocking booking on the same table,
 * the UPDATE fails with exclusion constraint ex_tbt_no_overlap and the transaction rolls back.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "table_bookings")
public class TableBooking extends BaseEntity {

    @Generated
    @Column(name = "booking_number", nullable = false, insertable = false, updatable = false)
    private Long bookingNumber;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id")
    private Customer customer;

    @Column(name = "guest_name", nullable = false, length = 120)
    private String guestName;

    @Column(name = "guest_phone_e164", nullable = false, length = 16)
    private String guestPhoneE164;

    @Column(name = "party_size", nullable = false)
    private int partySize;

    @Column(name = "starts_at", nullable = false)
    private Instant startsAt;

    @Column(name = "ends_at", nullable = false)
    private Instant endsAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private TableBookingStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 20)
    private BookingSource source;

    @Column(name = "requires_approval", nullable = false)
    private boolean requiresApproval;

    @Column(name = "seating_preference", length = 60)
    private String seatingPreference;

    @Column(name = "occasion", length = 60)
    private String occasion;

    @Column(name = "special_request", length = 300)
    private String specialRequest;

    @Column(name = "approved_at")
    private Instant approvedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "approved_by_user_id")
    private User approvedBy;

    @Column(name = "declined_reason", length = 300)
    private String declinedReason;

    @Column(name = "seated_at")
    private Instant seatedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancellation_reason", length = 300)
    private String cancellationReason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by_user_id", updatable = false)
    private User createdBy;

    @OneToMany(mappedBy = "booking", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<TableBookingTable> tables = new ArrayList<>();

    @OneToMany(mappedBy = "booking", cascade = CascadeType.ALL)
    @OrderBy("createdAt asc")
    private List<TableBookingHistory> history = new ArrayList<>();

    public TableBookingTable allocate(RestaurantTable table) {
        TableBookingTable allocation = new TableBookingTable(this, table);
        tables.add(allocation);
        return allocation;
    }

    public void transitionTo(TableBookingStatus next, ActorType actorType, User changedBy, String note) {
        TableBookingStatus previous = this.status;
        this.status = next;
        history.add(new TableBookingHistory(this, previous, next, actorType, changedBy, note));
    }
}
