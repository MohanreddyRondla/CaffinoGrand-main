package in.caffinogrand.api.partyhall.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Money received for a party hall booking. At launch it is recorded manually by staff (cash, UPI,
 * bank transfer), with who recorded it and when it was received. In Phase 9 a Razorpay payment link
 * creates a row with method RAZORPAY linked to a {@link Payment}. RECEIVED rows are summed into
 * PartyHallBooking.advancePaidAmount by a database trigger.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "booking_payments")
public class BookingPayment extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "party_hall_booking_id", nullable = false, updatable = false)
    private PartyHallBooking booking;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "payment_id", unique = true)
    private Payment payment;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 20)
    private BookingPaymentKind kind;

    @Enumerated(EnumType.STRING)
    @Column(name = "method", nullable = false, length = 20)
    private BookingPaymentMethod method;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private BookingPaymentStatus status;

    @Column(name = "amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    /** Receipt number or UPI / bank transaction reference (UTR). Unique per method unless voided. */
    @Column(name = "reference", length = 100)
    private String reference;

    @Column(name = "received_at")
    private Instant receivedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recorded_by_user_id")
    private User recordedBy;

    @Column(name = "note", length = 300)
    private String note;

    @Column(name = "voided_at")
    private Instant voidedAt;

    @Column(name = "void_reason", length = 300)
    private String voidReason;

    /** Part of an online payment refunded through the provider (manual payments are voided instead). */
    @Column(name = "refunded_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal refundedAmount = BigDecimal.ZERO.setScale(2);

    public BookingPayment(PartyHallBooking booking, BookingPaymentKind kind, BookingPaymentMethod method,
                          BookingPaymentStatus status, BigDecimal amount) {
        this.booking = booking;
        this.kind = kind;
        this.method = method;
        this.status = status;
        this.amount = amount;
    }
}
