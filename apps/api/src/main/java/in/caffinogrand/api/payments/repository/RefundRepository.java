package in.caffinogrand.api.payments.repository;

import in.caffinogrand.api.payments.domain.Refund;
import in.caffinogrand.api.payments.domain.RefundStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RefundRepository extends JpaRepository<Refund, UUID> {

    Optional<Refund> findByIdempotencyKey(String idempotencyKey);

    Optional<Refund> findByRazorpayRefundId(String razorpayRefundId);

    List<Refund> findByPaymentId(UUID paymentId);

    List<Refund> findByPaymentIdOrderByCreatedAtAsc(UUID paymentId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Refund r where r.id = :id")
    Optional<Refund> findByIdForUpdate(@Param("id") UUID id);

    List<Refund> findByStatusOrderByCreatedAtAsc(RefundStatus status);

    /** PENDING + PROCESSED: what the database trigger counts against the payment amount. */
    @Query("""
            select coalesce(sum(r.amount), 0) from Refund r where r.payment.id = :paymentId
               and r.status in (in.caffinogrand.api.payments.domain.RefundStatus.PENDING,
                                in.caffinogrand.api.payments.domain.RefundStatus.PROCESSED)""")
    BigDecimal sumActive(@Param("paymentId") UUID paymentId);

    @Query("""
            select count(r), coalesce(sum(r.amount), 0) from Refund r
             where r.status = in.caffinogrand.api.payments.domain.RefundStatus.PROCESSED
               and r.processedAt >= :from and r.processedAt < :to""")
    List<Object[]> processedBetween(@Param("from") Instant from, @Param("to") Instant to);
}
