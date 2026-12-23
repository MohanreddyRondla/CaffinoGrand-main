package in.caffinogrand.api.payments.repository;

import in.caffinogrand.api.payments.domain.PaymentTransaction;
import in.caffinogrand.api.payments.domain.PaymentTransactionType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentTransactionRepository extends JpaRepository<PaymentTransaction, UUID> {

    boolean existsByRazorpayPaymentIdAndType(String razorpayPaymentId, PaymentTransactionType type);

    List<PaymentTransaction> findByPaymentIdOrderByOccurredAtAsc(UUID paymentId);

    Optional<PaymentTransaction> findFirstByRazorpayPaymentIdOrderByOccurredAtAsc(String razorpayPaymentId);

    /** Last provider payment id seen for a payment (for refunds: the captured one). */
    @Query("""
            select t.razorpayPaymentId from PaymentTransaction t
             where t.payment.id = :paymentId and t.type = in.caffinogrand.api.payments.domain.PaymentTransactionType.CAPTURE
               and t.status = in.caffinogrand.api.payments.domain.PaymentTransactionStatus.SUCCESS
             order by t.occurredAt desc""")
    List<String> capturedProviderPaymentIds(@Param("paymentId") UUID paymentId);

    @Query("""
            select t from PaymentTransaction t
             where t.errorCode = 'AMOUNT_MISMATCH' and t.createdAt >= :from and t.createdAt < :to""")
    List<PaymentTransaction> amountMismatchesBetween(@Param("from") Instant from, @Param("to") Instant to);
}
