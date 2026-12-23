package in.caffinogrand.api.partyhall.repository;

import in.caffinogrand.api.partyhall.domain.BookingPayment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BookingPaymentRepository extends JpaRepository<BookingPayment, UUID> {

    List<BookingPayment> findByBookingIdOrderByCreatedAtAsc(UUID bookingId);

    java.util.Optional<BookingPayment> findByPaymentId(UUID paymentId);

    /** Sum of RECEIVED payments less online refunds (what the database trigger stores as advance_paid_amount), read fresh. */
    @org.springframework.data.jpa.repository.Query("""
            select coalesce(sum(p.amount - p.refundedAmount), 0) from BookingPayment p
             where p.booking.id = :bookingId and p.status = in.caffinogrand.api.partyhall.domain.BookingPaymentStatus.RECEIVED""")
    java.math.BigDecimal sumReceived(@org.springframework.data.repository.query.Param("bookingId") UUID bookingId);

    @org.springframework.data.jpa.repository.Query("""
            select count(p) > 0 from BookingPayment p
             where p.method = :method and lower(p.reference) = lower(:reference)
               and p.status <> in.caffinogrand.api.partyhall.domain.BookingPaymentStatus.VOIDED""")
    boolean referenceInUse(@org.springframework.data.repository.query.Param("method") in.caffinogrand.api.partyhall.domain.BookingPaymentMethod method,
                           @org.springframework.data.repository.query.Param("reference") String reference);
}
