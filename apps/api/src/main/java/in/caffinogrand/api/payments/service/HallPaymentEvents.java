package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.partyhall.domain.BookingPayment;
import in.caffinogrand.api.partyhall.domain.BookingPaymentKind;
import in.caffinogrand.api.partyhall.domain.BookingPaymentMethod;
import in.caffinogrand.api.partyhall.domain.BookingPaymentStatus;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus;
import in.caffinogrand.api.partyhall.repository.BookingPaymentRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentPurpose;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * Applies a verified online event to a party hall advance or balance payment. Called by
 * {@link PaymentEventProcessor} after its idempotency, amount and finality checks, in the same
 * transaction with the payment row locked.
 *
 * <p>A capture records a RECEIVED booking payment linked to the payment (the database then updates
 * advance_paid_amount). It never confirms the booking: staff confirm once the full advance is received.
 * Money that arrives for a closed enquiry, or above the quoted total, is still recorded (it was taken)
 * and flagged in the audit log and the reconciliation summary; any refund is a staff decision under the
 * cancellation policy, never automatic.
 */
@Component
class HallPaymentEvents {

    private static final Set<PartyHallBookingStatus> CLOSED = Set.of(PartyHallBookingStatus.REJECTED,
            PartyHallBookingStatus.CANCELLED, PartyHallBookingStatus.EXPIRED);

    private final PartyHallBookingRepository bookings;
    private final BookingPaymentRepository bookingPayments;
    private final AuditService audit;

    HallPaymentEvents(PartyHallBookingRepository bookings, BookingPaymentRepository bookingPayments, AuditService audit) {
        this.bookings = bookings;
        this.bookingPayments = bookingPayments;
        this.audit = audit;
    }

    void apply(Payment payment, VerifiedPaymentEvent e) {
        switch (e.type()) {
            case AUTHORIZED -> payment.setStatus(PaymentStatus.AUTHORIZED);
            case CAPTURED -> capture(payment, e);
            case FAILED -> {
                if (payment.getStatus() != PaymentStatus.CANCELLED) payment.setStatus(PaymentStatus.FAILED);
                String reason = e.errorDescription() == null ? "Payment failed" : e.errorDescription();
                payment.setFailureReason(reason.length() > 300 ? reason.substring(0, 300) : reason);
            }
        }
    }

    private void capture(Payment payment, VerifiedPaymentEvent e) {
        boolean stale = payment.getStatus() == PaymentStatus.CANCELLED; // paid on a checkout that had been closed
        payment.setStatus(PaymentStatus.CAPTURED);
        payment.setCapturedAt(e.occurredAt());
        PartyHallBooking booking = bookings.findByIdForUpdate(payment.getPartyHallBooking().getId()).orElseThrow();
        if (bookingPayments.findByPaymentId(payment.getId()).isPresent()) return;
        BigDecimal before = bookingPayments.sumReceived(booking.getId());
        BookingPaymentKind kind = payment.getPurpose() == PaymentPurpose.PARTY_HALL_BALANCE ? BookingPaymentKind.BALANCE : BookingPaymentKind.ADVANCE;
        BookingPayment bp = new BookingPayment(booking, kind, BookingPaymentMethod.RAZORPAY, BookingPaymentStatus.RECEIVED, payment.getAmount());
        bp.setPayment(payment);
        bp.setCurrency(payment.getCurrency());
        bp.setReference(e.providerPaymentId());
        bp.setReceivedAt(e.occurredAt());
        bp.setNote("Online payment");
        bookingPayments.save(bp);

        boolean closed = CLOSED.contains(booking.getStatus());
        boolean aboveQuote = booking.getQuotedAmount() != null && before.add(payment.getAmount()).compareTo(booking.getQuotedAmount()) > 0;
        if (stale && !closed && !aboveQuote) {
            BigDecimal dueThen = dueAtCapture(booking, before);
            Map<String, Object> s = new LinkedHashMap<>();
            s.put("enquiryNumber", booking.getEnquiryNumber());
            s.put("amount", payment.getAmount().toPlainString());
            s.put("dueBeforeThisPayment", dueThen.toPlainString());
            s.put("problem", "Paid on a checkout that had been closed because the amount due changed");
            AuditService.AuditEvent ev = AuditService.AuditEvent.of(AuditActions.PAYMENT_STALE_CHECKOUT, ActorType.SYSTEM, null, "payment", payment.getId(), s);
            AfterCommit.run(() -> audit.record(ev));
        }
        if (closed || aboveQuote) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("enquiryNumber", booking.getEnquiryNumber());
            d.put("bookingStatus", booking.getStatus().name());
            d.put("amount", payment.getAmount().toPlainString());
            d.put("problem", closed ? "Payment received for a closed enquiry" : "Payments exceed the quoted total");
            AuditService.AuditEvent ev = AuditService.AuditEvent.of(AuditActions.PAYMENT_RECEIVED_ON_CLOSED, ActorType.SYSTEM, null,
                    "payment", payment.getId(), d);
            AfterCommit.run(() -> audit.record(ev));
        }
    }

    /** What was still owed just before this payment: the advance while quoted / held, otherwise the quoted total. */
    private static BigDecimal dueAtCapture(PartyHallBooking b, BigDecimal received) {
        BigDecimal target = (b.getStatus() == PartyHallBookingStatus.CONFIRMED || b.getStatus() == PartyHallBookingStatus.COMPLETED
                || b.getAdvanceRequiredAmount() == null) ? b.getQuotedAmount() : b.getAdvanceRequiredAmount();
        return target == null ? BigDecimal.ZERO.setScale(2) : target.subtract(received).max(BigDecimal.ZERO);
    }
}
