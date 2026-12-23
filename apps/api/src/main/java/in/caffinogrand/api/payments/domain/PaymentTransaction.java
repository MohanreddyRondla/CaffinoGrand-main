package in.caffinogrand.api.payments.domain;

import in.caffinogrand.api.common.persistence.AppendOnlyEntity;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Append-only trail of provider and counter events for a payment, used for reconciliation.
 * (razorpayPaymentId, type) is unique, so the same Razorpay event is never recorded twice.
 * A CHECKOUT_CALLBACK row is only accepted when signatureVerified is true (database check).
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "payment_transactions")
public class PaymentTransaction extends AppendOnlyEntity {

    @Setter(AccessLevel.PACKAGE)
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "payment_id", nullable = false, updatable = false)
    private Payment payment;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 20, updatable = false)
    private PaymentTransactionType type;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20, updatable = false)
    private PaymentTransactionStatus status;

    @Column(name = "amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal amount;

    @Column(name = "currency", nullable = false, length = 3, updatable = false)
    private String currency = "INR";

    @Column(name = "razorpay_payment_id", length = 64, updatable = false)
    private String razorpayPaymentId;

    /** upi, card, netbanking, wallet: as reported by Razorpay. Never card numbers. */
    @Column(name = "provider_method", length = 30, updatable = false)
    private String providerMethod;

    @Column(name = "error_code", length = 100, updatable = false)
    private String errorCode;

    @Column(name = "error_description", length = 500, updatable = false)
    private String errorDescription;

    @Column(name = "signature_verified", nullable = false, updatable = false)
    private boolean signatureVerified;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 20, updatable = false)
    private PaymentEventSource source;

    /** Provider response with sensitive fields removed. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "raw_payload", updatable = false)
    private String rawPayload;

    @Column(name = "occurred_at", nullable = false, updatable = false)
    private Instant occurredAt;
}
