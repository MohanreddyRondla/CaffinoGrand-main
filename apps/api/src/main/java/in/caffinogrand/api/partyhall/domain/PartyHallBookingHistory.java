package in.caffinogrand.api.partyhall.domain;

import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.AppendOnlyEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Append-only record of party hall booking status changes. */
@Getter
@NoArgsConstructor
@Entity
@Table(name = "party_hall_booking_history")
public class PartyHallBookingHistory extends AppendOnlyEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false, updatable = false)
    private PartyHallBooking booking;

    @Enumerated(EnumType.STRING)
    @Column(name = "from_status", length = 20, updatable = false)
    private PartyHallBookingStatus fromStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "to_status", nullable = false, length = 20, updatable = false)
    private PartyHallBookingStatus toStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "actor_type", nullable = false, length = 20, updatable = false)
    private ActorType actorType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "changed_by_user_id", updatable = false)
    private User changedBy;

    @Column(name = "note", length = 300, updatable = false)
    private String note;

    public PartyHallBookingHistory(PartyHallBooking booking, PartyHallBookingStatus fromStatus,
                                   PartyHallBookingStatus toStatus, ActorType actorType, User changedBy, String note) {
        this.booking = booking;
        this.fromStatus = fromStatus;
        this.toStatus = toStatus;
        this.actorType = actorType;
        this.changedBy = changedBy;
        this.note = note;
    }
}
