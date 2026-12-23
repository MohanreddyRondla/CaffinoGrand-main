package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentStatus;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.orders.realtime.OrderEvents;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.domain.PaymentTransaction;
import in.caffinogrand.api.payments.domain.PaymentTransactionStatus;
import in.caffinogrand.api.payments.domain.PaymentTransactionType;
import in.caffinogrand.api.payments.domain.RefundSource;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.repository.PaymentTransactionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Applies server-verified online payment events (checkout result confirmed with the provider API,
 * signed webhook, reconciliation). Safe to call repeatedly, concurrently and in any order.
 *
 * <ul>
 *   <li>The payment row is locked, so concurrent deliveries of one event are applied once.</li>
 *   <li>Each (provider payment id, type) is recorded once in payment_transactions; a repeat is a no-op.</li>
 *   <li>An amount that differs from the payment attempt is recorded as a FAILED transaction and never
 *       captures anything.</li>
 *   <li>Never downgrades: a late FAILED event cannot undo a capture, and cannot override an
 *       authorisation that is still being captured.</li>
 *   <li>Only CAPTURED makes an order PAID (also enforced by a database trigger).</li>
 *   <li>Money that arrives for a food order that was already cancelled or rejected is refunded in full
 *       automatically (there is no order to fulfil). Party hall money is never refunded automatically.</li>
 * </ul>
 */
@Service
public class PaymentEventProcessor {

    private static final Logger log = LoggerFactory.getLogger(PaymentEventProcessor.class);

    public enum Outcome { APPLIED, DUPLICATE, AMOUNT_MISMATCH, IGNORED_ALREADY_FINAL, UNKNOWN_PAYMENT }

    private final PaymentRepository payments;
    private final PaymentTransactionRepository transactions;
    private final OrderRepository orders;
    private final OrderEvents events;
    private final Clock clock;
    private final HallPaymentEvents hallPayments;
    private final RefundService refunds;
    private final AuditService audit;

    public PaymentEventProcessor(PaymentRepository payments, PaymentTransactionRepository transactions,
                                 OrderRepository orders, OrderEvents events, Clock clock,
                                 HallPaymentEvents hallPayments, RefundService refunds, AuditService audit) {
        this.payments = payments;
        this.transactions = transactions;
        this.orders = orders;
        this.events = events;
        this.clock = clock;
        this.hallPayments = hallPayments;
        this.refunds = refunds;
        this.audit = audit;
    }

    @Transactional
    public Outcome apply(VerifiedPaymentEvent e) {
        // The payment is managed (locked) from here on: changes and new transactions (cascade PERSIST) are
        // flushed at commit. Do not call save(): merge would not cascade to the new transaction rows.
        Payment payment = payments.findByRazorpayOrderIdForUpdate(e.providerOrderId()).orElse(null);
        if (payment == null) {
            log.warn("payment event for unknown provider order {}", e.providerOrderId());
            return Outcome.UNKNOWN_PAYMENT;
        }
        PaymentTransactionType txType = switch (e.type()) {
            case AUTHORIZED -> PaymentTransactionType.AUTHORIZATION;
            case CAPTURED -> PaymentTransactionType.CAPTURE;
            case FAILED -> PaymentTransactionType.FAILURE;
        };
        if (e.providerPaymentId() != null && transactions.existsByRazorpayPaymentIdAndType(e.providerPaymentId(), txType)) {
            return Outcome.DUPLICATE;
        }
        boolean amountMatches = e.amount() != null && Money.round(e.amount()).compareTo(payment.getAmount()) == 0;
        if (e.type() != VerifiedPaymentEvent.Type.FAILED && !amountMatches) {
            payment.record(transaction(e, txType, PaymentTransactionStatus.FAILED, "AMOUNT_MISMATCH",
                    "Provider amount does not match the payment attempt"));
            log.error("payment amount mismatch for payment {}", payment.getId());
            audited(AuditActions.PAYMENT_AMOUNT_MISMATCH, payment, e);
            return Outcome.AMOUNT_MISMATCH;
        }
        if (PaymentStatus.CAPTURED_STATES.contains(payment.getStatus())) {
            // Already final: keep the trail, never downgrade.
            payment.record(transaction(e, txType, statusFor(e), e.errorCode(), e.errorDescription()));
            return Outcome.IGNORED_ALREADY_FINAL;
        }
        if (e.type() == VerifiedPaymentEvent.Type.FAILED && payment.getStatus() == PaymentStatus.AUTHORIZED) {
            // Another attempt failed while an authorised one is being captured: keep the authorisation.
            payment.record(transaction(e, txType, statusFor(e), e.errorCode(), e.errorDescription()));
            return Outcome.IGNORED_ALREADY_FINAL;
        }

        payment.record(transaction(e, txType, statusFor(e), e.errorCode(), e.errorDescription()));
        if (payment.getPurpose().isHall()) {
            hallPayments.apply(payment, e);
            if (e.type() != VerifiedPaymentEvent.Type.AUTHORIZED) {
                audited(e.type() == VerifiedPaymentEvent.Type.CAPTURED ? AuditActions.PAYMENT_CAPTURED : AuditActions.PAYMENT_FAILED, payment, e);
            }
            return Outcome.APPLIED;
        }
        Order order = orders.findByIdForUpdate(payment.getOrder().getId()).orElseThrow();
        switch (e.type()) {
            case AUTHORIZED -> {
                payment.setStatus(PaymentStatus.AUTHORIZED);
                order.setPaymentStatus(OrderPaymentStatus.AUTHORIZED);
            }
            case CAPTURED -> {
                payment.setStatus(PaymentStatus.CAPTURED);
                payment.setCapturedAt(e.occurredAt());
                order.setPaymentStatus(OrderPaymentStatus.PAID);
                if (order.getStatus() == OrderStatus.PENDING_PAYMENT) {
                    order.setPlacedAt(clock.instant());
                    order.transitionTo(OrderStatus.PLACED, ActorType.SYSTEM, null, "Online payment received");
                } else if (order.getStatus() == OrderStatus.CANCELLED || order.getStatus() == OrderStatus.REJECTED) {
                    payments.flush();
                    refunds.createSystemRefund(payment, RefundSource.LATE_PAYMENT,
                            "Payment received after the order was " + order.getStatus().name().toLowerCase() + "; refunded in full", null);
                }
                audited(AuditActions.PAYMENT_CAPTURED, payment, e);
            }
            case FAILED -> {
                if (payment.getStatus() != PaymentStatus.CANCELLED) payment.setStatus(PaymentStatus.FAILED);
                payment.setFailureReason(e.errorDescription() == null ? "Payment failed" : truncate(e.errorDescription(), 300));
                if (order.getPaymentStatus() == OrderPaymentStatus.UNPAID || order.getPaymentStatus() == OrderPaymentStatus.AUTHORIZED) {
                    order.setPaymentStatus(OrderPaymentStatus.FAILED);
                }
                audited(AuditActions.PAYMENT_FAILED, payment, e);
            }
        }
        events.changed(order, "PAYMENT_CHANGED");
        return Outcome.APPLIED;
    }

    private void audited(String action, Payment payment, VerifiedPaymentEvent e) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("purpose", payment.getPurpose().name());
        if (payment.getOrder() != null) d.put("orderNumber", payment.getOrder().getOrderNumber());
        if (payment.getPartyHallBooking() != null) d.put("enquiryNumber", payment.getPartyHallBooking().getEnquiryNumber());
        d.put("amount", payment.getAmount().toPlainString());
        if (e.amount() != null) d.put("providerAmount", Money.round(e.amount()).toPlainString());
        if (e.providerPaymentId() != null) d.put("providerPaymentId", e.providerPaymentId());
        if (e.providerMethod() != null) d.put("method", e.providerMethod());
        if (e.errorDescription() != null) d.put("failure", truncate(e.errorDescription(), 200));
        d.put("source", e.source().name());
        AuditService.AuditEvent ev = AuditService.AuditEvent.of(action, ActorType.SYSTEM, null, "payment", payment.getId(), d);
        AfterCommit.run(() -> audit.record(ev));
    }

    private static PaymentTransactionStatus statusFor(VerifiedPaymentEvent e) {
        return e.type() == VerifiedPaymentEvent.Type.FAILED ? PaymentTransactionStatus.FAILED : PaymentTransactionStatus.SUCCESS;
    }

    private static PaymentTransaction transaction(VerifiedPaymentEvent e, PaymentTransactionType type,
                                                  PaymentTransactionStatus status, String errorCode, String errorDescription) {
        PaymentTransaction t = new PaymentTransaction();
        t.setType(type);
        t.setStatus(status);
        t.setAmount(e.amount() == null ? BigDecimal.ZERO.setScale(2) : Money.round(e.amount()));
        t.setRazorpayPaymentId(e.providerPaymentId());
        t.setProviderMethod(truncate(e.providerMethod(), 30));
        t.setErrorCode(truncate(errorCode, 100));
        t.setErrorDescription(truncate(errorDescription, 500));
        t.setSignatureVerified(e.signatureVerified());
        t.setSource(e.source());
        t.setOccurredAt(e.occurredAt());
        return t;
    }

    static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
