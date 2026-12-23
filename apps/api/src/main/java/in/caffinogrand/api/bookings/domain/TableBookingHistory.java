package in.caffinogrand.api.bookings.domain;

import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.AppendOnlyEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Append-only record of table booking status changes. */
@Getter
@NoArgsConstructor
@Entity
@Table(name = "table_booking_history")
public class TableBookingHistory extends AppendOnlyEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false, updatable = false)
    private TableBooking booking;

    @Enumerated(EnumType.STRING)
    @Column(name = "from_status", length = 20, updatable = false)
    private TableBookingStatus fromStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "to_status", nullable = false, length = 20, updatable = false)
    private TableBookingStatus toStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "actor_type", nullable = false, length = 20, updatable = false)
    private ActorType actorType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "changed_by_user_id", updatable = false)
    private User changedBy;

    @Column(name = "note", length = 300, updatable = false)
    private String note;

    public TableBookingHistory(TableBooking booking, TableBookingStatus fromStatus, TableBookingStatus toStatus,
                               ActorType actorType, User changedBy, String note) {
        this.booking = booking;
        this.fromStatus = fromStatus;
        this.toStatus = toStatus;
        this.actorType = actorType;
        this.changedBy = changedBy;
        this.note = note;
    }
}
