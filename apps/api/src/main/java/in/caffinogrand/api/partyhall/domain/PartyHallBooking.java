package in.caffinogrand.api.partyhall.domain;

import in.caffinogrand.api.bookings.domain.BookingSource;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Generated;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Party hall enquiry and booking. Many enquiries can be open for the same date, but only one
 * booking in a blocking status (APPROVED, CONFIRMED, COMPLETED) may overlap a given window.
 * The database enforces this with ex_phb_no_overlap. A blocking booking must have startsAt and endsAt.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "party_hall_bookings")
public class PartyHallBooking extends BaseEntity {

    @Generated
    @Column(name = "enquiry_number", nullable = false, insertable = false, updatable = false)
    private Long enquiryNumber;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "party_hall_id", nullable = false)
    private PartyHall partyHall;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "package_id")
    private PartyHallPackage selectedPackage;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id")
    private Customer customer;

    @Column(name = "contact_name", nullable = false, length = 120)
    private String contactName;

    @Column(name = "contact_phone_e164", nullable = false, length = 16)
    private String contactPhoneE164;

    @Column(name = "contact_email", columnDefinition = "citext")
    private String contactEmail;

    @Enumerated(EnumType.STRING)
    @Column(name = "event_type", nullable = false, length = 20)
    private PartyEventType eventType;

    @Column(name = "event_date", nullable = false)
    private LocalDate eventDate;

    @Column(name = "slot_label", length = 60)
    private String slotLabel;

    @Column(name = "starts_at")
    private Instant startsAt;

    @Column(name = "ends_at")
    private Instant endsAt;

    @Column(name = "guest_count", nullable = false)
    private int guestCount;

    @Column(name = "budget_per_person", precision = 12, scale = 2)
    private BigDecimal budgetPerPerson;

    @Column(name = "requirements", columnDefinition = "text")
    private String requirements;

    /** Visible to staff only. */
    @Column(name = "internal_note", columnDefinition = "text")
    private String internalNote;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private PartyHallBookingStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 20)
    private BookingSource source;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "quoted_amount", precision = 12, scale = 2)
    private BigDecimal quotedAmount;

    @Column(name = "advance_required_amount", precision = 12, scale = 2)
    private BigDecimal advanceRequiredAmount;

    /** Maintained by the database: sum of RECEIVED booking payments. Read-only here. */
    @Column(name = "advance_paid_amount", nullable = false, precision = 12, scale = 2, insertable = false, updatable = false)
    private BigDecimal advancePaidAmount = BigDecimal.ZERO;

    @Column(name = "quotation_sent_at")
    private Instant quotationSentAt;

    @Column(name = "quotation_note", length = 1000)
    private String quotationNote;

    /** End of the temporary date hold (status APPROVED). */
    @Column(name = "hold_expires_at")
    private Instant holdExpiresAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "held_by_user_id")
    private User heldBy;

    @Column(name = "approved_at")
    private Instant approvedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "approved_by_user_id")
    private User approvedBy;

    @Column(name = "confirmed_at")
    private Instant confirmedAt;

    @Column(name = "rejected_reason", length = 300)
    private String rejectedReason;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancellation_reason", length = 300)
    private String cancellationReason;

    @OneToMany(mappedBy = "booking", cascade = CascadeType.ALL)
    @OrderBy("createdAt asc")
    private List<PartyHallBookingHistory> history = new ArrayList<>();

    @OneToMany(mappedBy = "booking")
    private List<BookingPayment> payments = new ArrayList<>();

    public void transitionTo(PartyHallBookingStatus next, ActorType actorType, User changedBy, String note) {
        PartyHallBookingStatus previous = this.status;
        this.status = next;
        history.add(new PartyHallBookingHistory(this, previous, next, actorType, changedBy, note));
    }
}
