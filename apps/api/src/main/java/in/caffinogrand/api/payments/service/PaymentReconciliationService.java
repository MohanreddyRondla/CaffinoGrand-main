package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.marketing.repository.CouponRedemptionRepository;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.orders.realtime.OrderEvents;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.orders.service.CustomerOrderService;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentReconciliationReport;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.domain.PaymentWebhookEvent;
import in.caffinogrand.api.payments.domain.Refund;
import in.caffinogrand.api.payments.domain.RefundSource;
import in.caffinogrand.api.payments.domain.RefundStatus;
import in.caffinogrand.api.payments.domain.WebhookEventStatus;
import in.caffinogrand.api.payments.repository.PaymentReconciliationReportRepository;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.repository.PaymentTransactionRepository;
import in.caffinogrand.api.payments.repository.PaymentWebhookEventRepository;
import in.caffinogrand.api.payments.repository.RefundRepository;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Keeps our payment records consistent with Razorpay.
 * <ul>
 *   <li>{@link #sweep()} (every few minutes): re-checks unfinished online payments with the provider,
 *       submits / re-checks pending refunds, refunds money still held for closed food orders, and
 *       retries webhook events that failed.</li>
 *   <li>{@link #expirePendingOrders()} (every minute): cancels online orders not paid within the window,
 *       after a last check with the provider so a payment that did go through is never lost.</li>
 *   <li>{@link #runReport} (daily, or on demand by staff): the sweep plus a summary of the last 24 hours and
 *       a list of anything that needs a person to look at it.</li>
 * </ul>
 */
@Service
public class PaymentReconciliationService {

    private static final Logger log = LoggerFactory.getLogger(PaymentReconciliationService.class);
    private static final int MAX_WEBHOOK_ATTEMPTS = 10;

    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final PaymentTransactionRepository transactions;
    private final PaymentWebhookEventRepository webhooks;
    private final PaymentReconciliationReportRepository reports;
    private final OrderRepository orders;
    private final OrderEvents orderEvents;
    private final CouponRedemptionRepository redemptions;
    private final OnlinePaymentService online;
    private final RefundService refundService;
    private final RazorpayWebhookService webhookService;
    private final PaymentGateway gateway;
    private final PaymentsProperties props;
    private final AuditService audit;
    private final JdbcTemplate jdbc;
    private final EntityManager em;
    private final ObjectMapper mapper;
    private final TransactionTemplate tx;
    private final Clock clock;

    public PaymentReconciliationService(PaymentRepository payments, RefundRepository refunds, PaymentTransactionRepository transactions,
                                        PaymentWebhookEventRepository webhooks, PaymentReconciliationReportRepository reports,
                                        OrderRepository orders, OrderEvents orderEvents, CouponRedemptionRepository redemptions,
                                        OnlinePaymentService online, RefundService refundService, RazorpayWebhookService webhookService,
                                        PaymentGateway gateway, PaymentsProperties props, AuditService audit, JdbcTemplate jdbc,
                                        EntityManager em, ObjectMapper mapper, TransactionTemplate tx, Clock clock) {
        this.payments = payments;
        this.refunds = refunds;
        this.transactions = transactions;
        this.webhooks = webhooks;
        this.reports = reports;
        this.orders = orders;
        this.orderEvents = orderEvents;
        this.redemptions = redemptions;
        this.online = online;
        this.refundService = refundService;
        this.webhookService = webhookService;
        this.gateway = gateway;
        this.props = props;
        this.audit = audit;
        this.jdbc = jdbc;
        this.em = em;
        this.mapper = mapper;
        this.tx = tx;
        this.clock = clock;
    }

    public record SweepResult(int checked, int corrected, boolean reachable) {
    }

    // ------------------------------------------------------------------ sweep

    public SweepResult sweep() {
        if (!gateway.isAvailable()) return new SweepResult(0, 0, false);
        Instant now = clock.instant();
        int checked = 0;
        int corrected = 0;
        boolean reachable = true;

        List<UUID> stale = tx.execute(s -> payments.findStale(
                EnumSet.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED, PaymentStatus.CANCELLED),
                now.minus(props.reconcileStaleAfter()), now.minus(props.reconcileLookback())).stream().map(Payment::getId).toList());
        for (UUID id : stale) {
            try {
                checked++;
                corrected += online.syncWithProvider(id);
            } catch (GatewayException e) {
                reachable = false;
                log.warn("reconciliation: provider check failed for payment {}", id);
                if (!e.isDefinitive()) break; // provider unreachable: try again next run
            }
        }

        // Money still held for food orders that were cancelled or rejected: refund in full (no refund exists yet).
        List<UUID> held = tx.execute(s -> payments.findCapturedOnClosedOrders().stream()
                .filter(p -> refunds.findByPaymentId(p.getId()).isEmpty()).map(Payment::getId).toList());
        for (UUID id : held) {
            tx.executeWithoutResult(s -> {
                Payment p = payments.findByIdForUpdate(id).orElseThrow();
                RefundSource source = p.getOrder().getStatus() == OrderStatus.REJECTED ? RefundSource.ORDER_REJECTED : RefundSource.LATE_PAYMENT;
                refundService.createSystemRefund(p, source, source == RefundSource.ORDER_REJECTED
                        ? "Order rejected; refunded in full" : "Payment received after the order was closed; refunded in full", null);
            });
            corrected++;
        }

        if (reachable) {
            for (Refund r : tx.execute(s -> refunds.findByStatusOrderByCreatedAtAsc(RefundStatus.PENDING))) {
                try {
                    checked++;
                    if (refundService.recheck(r.getId())) corrected++;
                } catch (GatewayException e) {
                    reachable = false;
                    if (!e.isDefinitive()) break;
                }
            }
        }

        for (PaymentWebhookEvent e : tx.execute(s -> webhooks.findByStatusOrderByReceivedAtAsc(WebhookEventStatus.FAILED))) {
            if (e.getProcessingAttempts() >= MAX_WEBHOOK_ATTEMPTS) continue;
            if (webhookService.process(e.getEventId()) == RazorpayWebhookService.Result.PROCESSED) corrected++;
        }
        return new SweepResult(checked, corrected, reachable);
    }

    // ------------------------------------------------------------------ unpaid online orders

    /** Cancels online orders whose payment window has ended, after a final check with the provider. */
    public int expirePendingOrders() {
        Instant cutoff = clock.instant().minus(props.pendingOrderWindow());
        List<Long> due = tx.execute(s -> orders.findPendingPaymentBefore(cutoff).stream().map(Order::getOrderNumber).toList());
        int cancelled = 0;
        for (Long n : due) {
            UUID paymentId = tx.execute(s -> orders.findByOrderNumber(n).flatMap(o -> payments.findOnlineForOrder(o.getId()))
                    .map(Payment::getId).orElse(null));
            if (paymentId != null && gateway.isAvailable()) {
                try {
                    online.syncWithProvider(paymentId);
                } catch (GatewayException e) {
                    log.warn("order {} payment could not be checked; will try again before cancelling", n);
                    continue;
                }
            }
            Boolean done = tx.execute(s -> {
                // Lock order: payment first, then order (the same order as PaymentEventProcessor), so they cannot deadlock.
                Payment p = paymentId == null ? null : payments.findByIdForUpdate(paymentId).orElse(null);
                Order o = orders.findByOrderNumberForUpdate(n).orElse(null);
                if (o == null || o.getStatus() != OrderStatus.PENDING_PAYMENT) return false;
                if (p != null && (p.getStatus() == PaymentStatus.AUTHORIZED || PaymentStatus.CAPTURED_STATES.contains(p.getStatus()))) {
                    return false; // money is on its way: the capture will place the order
                }
                Instant now = clock.instant();
                o.setCancelledAt(now);
                o.setCancellationReason("Online payment was not completed in time");
                o.transitionTo(OrderStatus.CANCELLED, ActorType.SYSTEM, null, "Online payment was not completed in time");
                CustomerOrderService.reverseCoupon(o, now, redemptions);
                if (p != null) p.setStatus(PaymentStatus.CANCELLED);
                orderEvents.changed(o, "STATUS_CHANGED");
                AuditService.AuditEvent ev = AuditService.AuditEvent.of(AuditActions.ORDER_PAYMENT_EXPIRED, ActorType.SYSTEM, null, "order",
                        o.getId(), Map.of("orderNumber", o.getOrderNumber(), "window", props.pendingOrderWindow().toString()));
                AfterCommit.run(() -> audit.record(ev));
                return true;
            });
            if (Boolean.TRUE.equals(done)) cancelled++;
        }
        return cancelled;
    }

    // ------------------------------------------------------------------ staff re-check

    /** Re-checks one payment (and its pending refunds) with the provider now. */
    public void recheck(AuthPrincipal staff, UUID paymentId) {
        Payment p = tx.execute(s -> payments.findById(paymentId).orElseThrow(() -> ApiException.notFound("Payment")));
        if (p.getRazorpayOrderId() == null) throw ApiException.conflict("COUNTER_PAYMENT", "Counter payments are not checked with Razorpay.");
        if (!gateway.isAvailable()) throw ApiException.conflict("ONLINE_PAYMENT_UNAVAILABLE", "Online payments are not configured.");
        int changed;
        try {
            changed = online.syncWithProvider(paymentId);
            for (Refund r : tx.execute(s -> refunds.findByPaymentId(paymentId))) {
                if (r.getStatus() == RefundStatus.PENDING && refundService.recheck(r.getId())) changed++;
            }
        } catch (GatewayException e) {
            throw ApiException.conflict("PROVIDER_UNREACHABLE", "Razorpay could not be reached. Please try again in a few minutes.");
        }
        int c = changed;
        audit.record(AuditService.AuditEvent.of(AuditActions.PAYMENT_RECHECKED, ActorType.STAFF, staff.userId(), "payment", paymentId,
                Map.of("changes", c)));
    }

    // ------------------------------------------------------------------ report

    public PaymentReconciliationReport runReport(PaymentReconciliationReport.Trigger trigger, UUID userId) {
        SweepResult sweep;
        try {
            sweep = sweep();
        } catch (RuntimeException e) {
            log.error("reconciliation sweep failed: {}", e.getClass().getSimpleName());
            sweep = new SweepResult(0, 0, false);
        }
        SweepResult result = sweep;
        Instant end = clock.instant();
        Instant start = end.minus(Duration.ofHours(24));
        PaymentReconciliationReport saved = tx.execute(s -> {
            List<Map<String, Object>> issues = issues(start, end, result);
            Object[] cap = payments.capturedBetween(start, end).get(0);
            Object[] ref = refunds.processedBetween(start, end).get(0);
            PaymentReconciliationReport r = new PaymentReconciliationReport();
            r.setTriggerType(trigger);
            if (userId != null) r.setRunBy(em.getReference(User.class, userId));
            r.setPeriodStart(start);
            r.setPeriodEnd(end);
            r.setCapturedCount(((Number) cap[0]).intValue());
            r.setCapturedAmount(((BigDecimal) cap[1]).setScale(2));
            r.setRefundedCount(((Number) ref[0]).intValue());
            r.setRefundedAmount(((BigDecimal) ref[1]).setScale(2));
            r.setFailedCount((int) payments.countFailedBetween(start, end));
            r.setCheckedCount(result.checked());
            r.setCorrectedCount(result.corrected());
            r.setIssueCount(issues.size());
            r.setIssues(mapper.writeValueAsString(issues));
            r.setProviderReachable(gateway.isAvailable() && result.reachable());
            reports.saveAndFlush(r);
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("trigger", trigger.name());
            d.put("issues", issues.size());
            d.put("corrected", result.corrected());
            AuditService.AuditEvent ev = AuditService.AuditEvent.of(AuditActions.PAYMENT_RECONCILED,
                    userId == null ? ActorType.SYSTEM : ActorType.STAFF, userId, "payment_reconciliation_report", r.getId(), d);
            AfterCommit.run(() -> audit.record(ev));
            return r;
        });
        return saved;
    }

    private List<Map<String, Object>> issues(Instant start, Instant end, SweepResult sweep) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (gateway.isAvailable() && !sweep.reachable()) {
            out.add(issue("PROVIDER_UNREACHABLE", "Razorpay could not be reached during this check; some payments were not re-checked.", null, null));
        }
        transactions.amountMismatchesBetween(start, end).forEach(t -> out.add(issue("AMOUNT_MISMATCH",
                "Razorpay reported ₹" + t.getAmount().toPlainString() + " but ₹" + t.getPayment().getAmount().toPlainString()
                        + " was expected. Nothing was marked paid; check the payment in the Razorpay Dashboard.",
                t.getPayment().getId(), reference(t.getPayment()))));
        Instant authorizedBefore = clock.instant().minus(props.authorizedAlertAfter());
        jdbc.queryForList("""
                select id from payments where method = 'RAZORPAY' and status = 'AUTHORIZED' and updated_at < ?""", UUID.class,
                java.sql.Timestamp.from(authorizedBefore)).forEach(id -> payments.findById(id).ifPresent(p -> out.add(issue(
                "AUTHORIZED_NOT_CAPTURED", "Authorised but not captured. Check that auto-capture is on in the Razorpay Dashboard.",
                p.getId(), reference(p)))));
        payments.findCapturedOnClosedOrders().forEach(p -> {
            boolean refunding = refunds.findByPaymentId(p.getId()).stream().anyMatch(r -> r.getStatus() != RefundStatus.FAILED);
            if (!refunding) out.add(issue("CLOSED_ORDER_PAID", "Money is held for a cancelled or rejected order and no refund is in progress.",
                    p.getId(), reference(p)));
        });
        Instant pendingBefore = clock.instant().minus(Duration.ofHours(24));
        refunds.findByStatusOrderByCreatedAtAsc(RefundStatus.PENDING).stream().filter(r -> r.getCreatedAt().isBefore(pendingBefore))
                .forEach(r -> out.add(issue("REFUND_PENDING", "Refund of ₹" + r.getAmount().toPlainString() + " has been pending for over a day.",
                        r.getPayment().getId(), reference(r.getPayment()))));
        refunds.findByStatusOrderByCreatedAtAsc(RefundStatus.FAILED).stream()
                .filter(r -> r.getUpdatedAt() != null && !r.getUpdatedAt().isBefore(start))
                .forEach(r -> out.add(issue("REFUND_FAILED", "Refund of ₹" + r.getAmount().toPlainString() + " failed: "
                        + (r.getFailureReason() == null ? "no reason given" : r.getFailureReason()), r.getPayment().getId(), reference(r.getPayment()))));
        long failedHooks = webhooks.findByStatusOrderByReceivedAtAsc(WebhookEventStatus.FAILED).size();
        if (failedHooks > 0) out.add(issue("WEBHOOK_FAILED", failedHooks + " webhook event(s) could not be processed.", null, null));
        long invalid = webhooks.countInvalidBetween(start, end);
        if (invalid > 0) {
            out.add(issue("INVALID_SIGNATURES", invalid + " webhook delivery(ies) had an invalid signature. Check that the webhook secret "
                    + "matches the Razorpay Dashboard; repeated invalid requests may be someone probing the endpoint.", null, null));
        }
        jdbc.queryForList("""
                select after_state->>'enquiryNumber' as enquiry, after_state->>'amount' as amount,
                       after_state->>'dueBeforeThisPayment' as due, entity_id
                  from audit_logs where action = 'payment.stale_checkout_paid' and created_at >= ? and created_at < ?""",
                java.sql.Timestamp.from(start), java.sql.Timestamp.from(end)).forEach(row -> out.add(issue("HALL_STALE_CHECKOUT",
                "₹" + row.get("amount") + " was paid on a checkout that had been closed (only ₹" + row.get("due")
                        + " was due at the time). It counts towards the quoted total; check with the customer and refund any difference if appropriate.",
                (UUID) row.get("entity_id"), "Enquiry #" + row.get("enquiry"))));
        jdbc.queryForList("""
                select enquiry_number, advance_paid_amount, quoted_amount from party_hall_bookings
                 where quoted_amount is not null and advance_paid_amount > quoted_amount""").forEach(row -> out.add(issue("HALL_OVERPAID",
                "Payments of ₹" + row.get("advance_paid_amount") + " exceed the quoted total of ₹" + row.get("quoted_amount")
                        + ". Refund the difference if appropriate.", null, "Enquiry #" + row.get("enquiry_number"))));
        jdbc.queryForList("""
                select distinct b.enquiry_number from party_hall_bookings b
                  join booking_payments bp on bp.party_hall_booking_id = b.id
                 where b.status in ('REJECTED', 'CANCELLED', 'EXPIRED') and bp.method = 'RAZORPAY' and bp.status = 'RECEIVED'
                   and bp.amount > bp.refunded_amount""").forEach(row -> out.add(issue("HALL_PAID_WHILE_CLOSED",
                "An online payment is held for a closed enquiry. Decide on any refund under the cancellation policy.", null,
                "Enquiry #" + row.get("enquiry_number"))));
        return out;
    }

    private static Map<String, Object> issue(String type, String message, UUID paymentId, String reference) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        m.put("message", message);
        if (paymentId != null) m.put("paymentId", paymentId.toString());
        if (reference != null) m.put("reference", reference);
        return m;
    }

    static String reference(Payment p) {
        if (p.getOrder() != null) return "Order #" + p.getOrder().getOrderNumber();
        if (p.getPartyHallBooking() != null) return "Enquiry #" + p.getPartyHallBooking().getEnquiryNumber();
        return null;
    }
}
