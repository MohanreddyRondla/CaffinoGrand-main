package in.caffinogrand.api.payments.repository;

import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentMethod;
import in.caffinogrand.api.payments.domain.PaymentPurpose;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentRepository extends JpaRepository<Payment, UUID> {

    Optional<Payment> findByIdempotencyKey(String idempotencyKey);

    /**
     * Locks the payment while a callback, webhook or reconciliation updates it, so concurrent
     * deliveries of the same success event are applied once.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Payment p where p.razorpayOrderId = :razorpayOrderId")
    Optional<Payment> findByRazorpayOrderIdForUpdate(@Param("razorpayOrderId") String razorpayOrderId);

    Optional<Payment> findByRazorpayOrderId(String razorpayOrderId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Payment p where p.id = :id")
    Optional<Payment> findByIdForUpdate(@Param("id") UUID id);

    List<Payment> findByOrderIdOrderByCreatedAtAsc(UUID orderId);

    @Query("select p from Payment p where p.order.id = :orderId and p.method = in.caffinogrand.api.payments.domain.PaymentMethod.RAZORPAY")
    Optional<Payment> findOnlineForOrder(@Param("orderId") UUID orderId);

    /** Locks the online payment of an order (by order number) without loading or locking the order. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select p from Payment p where p.method = in.caffinogrand.api.payments.domain.PaymentMethod.RAZORPAY
               and p.order.id = (select o.id from Order o where o.orderNumber = :orderNumber)""")
    Optional<Payment> findOnlineForOrderNumberForUpdate(@Param("orderNumber") long orderNumber);

    List<Payment> findByPartyHallBookingIdOrderByCreatedAtAsc(UUID bookingId);

    List<Payment> findByPartyHallBookingIdAndStatusIn(UUID bookingId, Collection<PaymentStatus> statuses);

    /**
     * Closes a hall booking's open online attempts (CREATED / FAILED) after the amount due changed, so the
     * old Razorpay order is no longer offered. Rows being updated by a payment event right now are skipped
     * (SKIP LOCKED): that event finishes, and an overpayment is then flagged for staff.
     */
    @org.springframework.data.jpa.repository.Modifying
    @Query(value = """
            update payments set status = 'CANCELLED', updated_at = now(), version = version + 1
             where id in (select id from payments where party_hall_booking_id = :bookingId and status in ('CREATED', 'FAILED')
                          for update skip locked)""", nativeQuery = true)
    int closeOpenHallAttempts(@Param("bookingId") UUID bookingId);

    /** Online payments that are not final yet and were not updated recently: candidates for a provider re-check. */
    @Query("""
            select p from Payment p
             where p.method = in.caffinogrand.api.payments.domain.PaymentMethod.RAZORPAY
               and p.status in :statuses and p.updatedAt < :before and p.createdAt > :since
             order by p.createdAt""")
    List<Payment> findStale(@Param("statuses") Collection<PaymentStatus> statuses, @Param("before") Instant before,
                            @Param("since") Instant since);

    @Query("""
            select p from Payment p
             where p.purpose in :purposes and p.status in :statuses and p.method in :methods
               and p.createdAt >= :from and p.createdAt < :to
             order by p.createdAt desc""")
    Page<Payment> search(@Param("purposes") Collection<PaymentPurpose> purposes, @Param("statuses") Collection<PaymentStatus> statuses,
                         @Param("methods") Collection<PaymentMethod> methods, @Param("from") Instant from, @Param("to") Instant to,
                         Pageable page);

    @Query("""
            select count(p), coalesce(sum(p.amount), 0) from Payment p
             where p.capturedAt >= :from and p.capturedAt < :to
               and p.status in (in.caffinogrand.api.payments.domain.PaymentStatus.CAPTURED,
                                in.caffinogrand.api.payments.domain.PaymentStatus.PARTIALLY_REFUNDED,
                                in.caffinogrand.api.payments.domain.PaymentStatus.REFUNDED)""")
    List<Object[]> capturedBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Captured online payments whose order was closed (cancelled / rejected) and that still hold money. */
    @Query("""
            select p from Payment p join p.order o
             where p.method = in.caffinogrand.api.payments.domain.PaymentMethod.RAZORPAY
               and p.status in (in.caffinogrand.api.payments.domain.PaymentStatus.CAPTURED,
                                in.caffinogrand.api.payments.domain.PaymentStatus.PARTIALLY_REFUNDED)
               and o.status in (in.caffinogrand.api.orders.domain.OrderStatus.CANCELLED,
                                in.caffinogrand.api.orders.domain.OrderStatus.REJECTED)""")
    List<Payment> findCapturedOnClosedOrders();

    /** Online payments that failed in a period (for the reconciliation summary). */
    @Query("""
            select count(p) from Payment p
             where p.method = in.caffinogrand.api.payments.domain.PaymentMethod.RAZORPAY
               and p.status = in.caffinogrand.api.payments.domain.PaymentStatus.FAILED
               and p.updatedAt >= :from and p.updatedAt < :to""")
    long countFailedBetween(@Param("from") Instant from, @Param("to") Instant to);
}
