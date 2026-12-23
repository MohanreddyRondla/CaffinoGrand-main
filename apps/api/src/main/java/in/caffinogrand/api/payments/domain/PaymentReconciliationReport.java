package in.caffinogrand.api.payments.domain;

import in.caffinogrand.api.common.persistence.AppendOnlyEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;

/** One reconciliation run (daily, or on demand by an owner / manager). Append-only. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "payment_reconciliation_reports")
public class PaymentReconciliationReport extends AppendOnlyEntity {

    public enum Trigger { SCHEDULED, MANUAL }

    @Enumerated(EnumType.STRING)
    @Column(name = "trigger_type", nullable = false, length = 20, updatable = false)
    private Trigger triggerType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "run_by_user_id", updatable = false)
    private User runBy;

    @Column(name = "period_start", nullable = false, updatable = false)
    private Instant periodStart;

    @Column(name = "period_end", nullable = false, updatable = false)
    private Instant periodEnd;

    @Column(name = "captured_count", nullable = false, updatable = false)
    private int capturedCount;

    @Column(name = "captured_amount", nullable = false, precision = 14, scale = 2, updatable = false)
    private BigDecimal capturedAmount;

    @Column(name = "refunded_count", nullable = false, updatable = false)
    private int refundedCount;

    @Column(name = "refunded_amount", nullable = false, precision = 14, scale = 2, updatable = false)
    private BigDecimal refundedAmount;

    @Column(name = "failed_count", nullable = false, updatable = false)
    private int failedCount;

    /** Payments and refunds re-checked with the provider during this run. */
    @Column(name = "checked_count", nullable = false, updatable = false)
    private int checkedCount;

    /** Of those, how many were out of date here and were corrected from the provider's records. */
    @Column(name = "corrected_count", nullable = false, updatable = false)
    private int correctedCount;

    @Column(name = "issue_count", nullable = false, updatable = false)
    private int issueCount;

    /** JSON array of {type, message, paymentId?, reference?}. No personal or card data. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "issues", nullable = false, updatable = false)
    private String issues;

    @Column(name = "provider_reachable", nullable = false, updatable = false)
    private boolean providerReachable;
}
