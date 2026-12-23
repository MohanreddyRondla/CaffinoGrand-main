package in.caffinogrand.api.payments.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Refund of a payment (full or partial). A database trigger rejects any refund that would make
 * PENDING + PROCESSED refunds exceed the payment amount; the idempotency key stops duplicate requests.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "refunds")
public class Refund extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "payment_id", nullable = false, updatable = false)
    private Payment payment;

    @Column(name = "amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal amount;

    @Column(name = "currency", nullable = false, length = 3, updatable = false)
    private String currency = "INR";

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private RefundStatus status;

    @Column(name = "reason", nullable = false, length = 300)
    private String reason;

    @Column(name = "razorpay_refund_id", length = 64, unique = true)
    private String razorpayRefundId;

    @Column(name = "idempotency_key", nullable = false, length = 64, unique = true, updatable = false)
    private String idempotencyKey;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "initiated_by_user_id", updatable = false)
    private User initiatedBy;

    @Column(name = "processed_at")
    private Instant processedAt;

    @Column(name = "failure_reason", length = 300)
    private String failureReason;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 20, updatable = false)
    private RefundSource source = RefundSource.STAFF;

    /** How many times the refund request was sent to the provider (retried until it has a provider id). */
    @Column(name = "submit_attempts", nullable = false)
    private int submitAttempts;

    /** Sanitised provider error detail (JSON object) when the provider refused this refund; see ProviderError. */
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
    @Column(name = "provider_error")
    private String providerError;

    @Column(name = "last_attempt_at")
    private Instant lastAttemptAt;

    public Refund(Payment payment, BigDecimal amount, String reason, String idempotencyKey, RefundSource source) {
        this(payment, amount, reason, idempotencyKey);
        this.source = source;
    }

    /**
     * Idempotency key sent to the provider (Razorpay X-Refund-Idempotency): the refund id without dashes, 32 hex
     * characters. Razorpay accepts only letters, digits, "_" and "-", so the internal key (e.g. "staff:<uuid>",
     * used for our own duplicate-request check) is never sent. Stable for the refund, so every retry of the same
     * refund carries the same key and cannot create a second refund.
     */
    public String providerIdempotencyKey() {
        return getId().toString().replace("-", "");
    }

    /** Our reference sent to the provider as the refund receipt: "rf_" + id without dashes (35 characters). */
    public String receipt() {
        return "rf_" + getId().toString().replace("-", "");
    }

    public Refund(Payment payment, BigDecimal amount, String reason, String idempotencyKey) {
        this.payment = payment;
        this.amount = amount;
        this.currency = payment.getCurrency();
        this.reason = reason;
        this.idempotencyKey = idempotencyKey;
        this.status = RefundStatus.PENDING;
    }
}
