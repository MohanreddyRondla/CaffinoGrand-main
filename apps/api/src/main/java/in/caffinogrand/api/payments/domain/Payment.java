package in.caffinogrand.api.payments.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * One payment attempt for an order (or, from Phase 9, a party hall advance).
 * A failed online attempt can be followed by a new attempt, but the database allows only one
 * AUTHORIZED / CAPTURED / PARTIALLY_REFUNDED payment per order. RAZORPAY payments carry the
 * Razorpay order id; counter payments (cash / UPI at pickup) must record who collected them.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "payments")
public class Payment extends BaseEntity {

    @Enumerated(EnumType.STRING)
    @Column(name = "purpose", nullable = false, length = 30, updatable = false)
    private PaymentPurpose purpose;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id", updatable = false)
    private Order order;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "party_hall_booking_id", updatable = false)
    private PartyHallBooking partyHallBooking;

    @Enumerated(EnumType.STRING)
    @Column(name = "method", nullable = false, length = 20, updatable = false)
    private PaymentMethod method;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private PaymentStatus status;

    @Column(name = "amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal amount;

    @Column(name = "amount_refunded", nullable = false, precision = 12, scale = 2)
    private BigDecimal amountRefunded = BigDecimal.ZERO;

    @Column(name = "currency", nullable = false, length = 3, updatable = false)
    private String currency = "INR";

    @Column(name = "razorpay_order_id", length = 64, unique = true)
    private String razorpayOrderId;

    @Column(name = "idempotency_key", nullable = false, length = 64, unique = true, updatable = false)
    private String idempotencyKey;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "collected_by_user_id")
    private User collectedBy;

    @Column(name = "collected_at")
    private Instant collectedAt;

    @Column(name = "captured_at")
    private Instant capturedAt;

    @Column(name = "failure_reason", length = 300)
    private String failureReason;

    @OneToMany(mappedBy = "payment", cascade = CascadeType.PERSIST)
    @OrderBy("occurredAt asc")
    private List<PaymentTransaction> transactions = new ArrayList<>();

    @OneToMany(mappedBy = "payment")
    private List<Refund> refunds = new ArrayList<>();

    public static Payment forOrder(Order order, PaymentMethod method, BigDecimal amount, String idempotencyKey) {
        Payment p = new Payment();
        p.purpose = PaymentPurpose.ORDER;
        p.order = order;
        p.method = method;
        p.status = PaymentStatus.CREATED;
        p.amount = amount;
        p.currency = order.getCurrency();
        p.idempotencyKey = idempotencyKey;
        return p;
    }

    /** Online advance or balance for a party hall booking (always Razorpay). */
    public static Payment forHall(PartyHallBooking booking, PaymentPurpose purpose, BigDecimal amount, String idempotencyKey) {
        if (!purpose.isHall()) throw new IllegalArgumentException("Not a party hall purpose: " + purpose);
        Payment p = new Payment();
        p.purpose = purpose;
        p.partyHallBooking = booking;
        p.method = PaymentMethod.RAZORPAY;
        p.status = PaymentStatus.CREATED;
        p.amount = amount;
        p.currency = booking.getCurrency();
        p.idempotencyKey = idempotencyKey;
        return p;
    }

    public PaymentTransaction record(PaymentTransaction transaction) {
        transaction.setPayment(this);
        transactions.add(transaction);
        return transaction;
    }
}
