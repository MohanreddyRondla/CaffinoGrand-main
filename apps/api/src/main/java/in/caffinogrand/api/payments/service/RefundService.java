package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentStatus;
import in.caffinogrand.api.orders.realtime.OrderEvents;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.partyhall.domain.BookingPayment;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus;
import in.caffinogrand.api.partyhall.repository.BookingPaymentRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentMethod;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.domain.Refund;
import in.caffinogrand.api.payments.domain.RefundSource;
import in.caffinogrand.api.payments.domain.RefundStatus;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.repository.PaymentTransactionRepository;
import in.caffinogrand.api.payments.repository.RefundRepository;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Refunds of online (Razorpay) payments. A refund row is written first (PENDING; the database refuses a
 * total above the payment amount), then sent to the provider after commit with an idempotency key and
 * our receipt. If the response is lost, the next attempt first looks the refund up by receipt, so a
 * refund is never created twice. Webhooks and reconciliation move it to PROCESSED or FAILED.
 *
 * <p>Counter payments (cash / UPI at the counter, manual hall payments) are not refunded here.
 *
 * <p>Party hall: a staff refund counts against the booking's received total as soon as it is requested
 * (and is restored if the refund fails), so a confirmed booking can never fall below its required
 * advance (Phase 8 rule, also enforced by the database).
 */
@Service
public class RefundService {

    private static final Logger log = LoggerFactory.getLogger(RefundService.class);
    private static final Pattern CLIENT_KEY = Pattern.compile("^[A-Za-z0-9_-]{16,64}$");
    private static final Pattern RECEIPT = Pattern.compile("^rf_([0-9a-f]{32})$");

    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final PaymentTransactionRepository transactions;
    private final OrderRepository orders;
    private final OrderEvents orderEvents;
    private final BookingPaymentRepository bookingPayments;
    private final PartyHallBookingRepository bookings;
    private final PaymentGateway gateway;
    private final AuditService audit;
    private final EntityManager em;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final tools.jackson.databind.ObjectMapper mapper;

    public RefundService(PaymentRepository payments, RefundRepository refunds, PaymentTransactionRepository transactions,
                         OrderRepository orders, OrderEvents orderEvents, BookingPaymentRepository bookingPayments,
                         PartyHallBookingRepository bookings, PaymentGateway gateway, AuditService audit, EntityManager em,
                         org.springframework.transaction.PlatformTransactionManager txManager, Clock clock,
                         tools.jackson.databind.ObjectMapper mapper) {
        this.mapper = mapper;
        this.payments = payments;
        this.refunds = refunds;
        this.transactions = transactions;
        this.orders = orders;
        this.orderEvents = orderEvents;
        this.bookingPayments = bookingPayments;
        this.bookings = bookings;
        this.gateway = gateway;
        this.audit = audit;
        this.em = em;
        // REQUIRES_NEW: submission also runs from after-commit callbacks, where a plain REQUIRED template would
        // join the already-committed transaction and its changes would be lost.
        this.tx = new TransactionTemplate(txManager);
        this.tx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.clock = clock;
    }

    // ------------------------------------------------------------------ requests

    /**
     * Full refund of whatever is left on a food order payment, created by the system (order rejected,
     * or money arrived after the order was closed). The caller holds the payment row lock. Sent to the
     * provider after commit; reconciliation retries if that fails.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Refund createSystemRefund(Payment payment, RefundSource source, String reason, UUID initiatedByUserId) {
        if (payment.getMethod() != PaymentMethod.RAZORPAY || payment.getPurpose().isHall()) {
            throw new IllegalArgumentException("System refunds are only for online food order payments");
        }
        String key = source.name().toLowerCase() + ":" + payment.getId();
        Optional<Refund> existing = refunds.findByIdempotencyKey(key);
        if (existing.isPresent()) return existing.get();
        BigDecimal remaining = payment.getAmount().subtract(refunds.sumActive(payment.getId()));
        if (remaining.signum() <= 0) return null;
        Refund r = new Refund(payment, remaining, truncate(reason, 300), key, source);
        if (initiatedByUserId != null) r.setInitiatedBy(em.getReference(User.class, initiatedByUserId));
        refunds.saveAndFlush(r);
        audited(AuditActions.PAYMENT_REFUND_REQUESTED, initiatedByUserId == null ? ActorType.SYSTEM : ActorType.STAFF,
                initiatedByUserId, r, null);
        UUID id = r.getId();
        AfterCommit.run(() -> submitQuietly(id));
        return r;
    }

    /** Owner / manager refund (payments.refund): full or partial, with a reason, once per Idempotency-Key. */
    @Transactional
    public Refund requestStaffRefund(AuthPrincipal staff, UUID paymentId, BigDecimal amount, String reason, String clientKey) {
        if (clientKey == null || !CLIENT_KEY.matcher(clientKey).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_REQUIRED",
                    "Missing or invalid Idempotency-Key header (16–64 letters, digits, '-' or '_').");
        }
        String key = "staff:" + clientKey;
        BigDecimal value = amount.setScale(2, RoundingMode.HALF_UP);
        Optional<Refund> existing = refunds.findByIdempotencyKey(key);
        if (existing.isPresent()) {
            Refund r = existing.get();
            if (r.getPayment().getId().equals(paymentId) && r.getAmount().compareTo(value) == 0) return r;
            throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED", "This refund request was already used for a different refund.");
        }
        if (!gateway.isAvailable()) {
            throw ApiException.conflict("ONLINE_PAYMENT_UNAVAILABLE", "Online payments are not configured, so refunds cannot be sent.");
        }
        Payment payment = payments.findByIdForUpdate(paymentId).orElseThrow(() -> ApiException.notFound("Payment"));
        // Re-check under the payment row lock: an identical request that raced us has committed by now.
        Optional<Refund> raced = refunds.findByIdempotencyKey(key);
        if (raced.isPresent()) {
            Refund r = raced.get();
            if (r.getPayment().getId().equals(paymentId) && r.getAmount().compareTo(value) == 0) return r;
            throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED", "This refund request was already used for a different refund.");
        }
        if (payment.getMethod() != PaymentMethod.RAZORPAY) {
            throw ApiException.conflict("COUNTER_PAYMENT", "Cash and counter UPI payments are refunded at the counter, not online.");
        }
        if (payment.getStatus() != PaymentStatus.CAPTURED && payment.getStatus() != PaymentStatus.PARTIALLY_REFUNDED) {
            throw ApiException.conflict("NOT_REFUNDABLE", "Only received online payments can be refunded.");
        }
        if (value.signum() <= 0) throw new FieldValidationException("amount", "Enter an amount above ₹0.");
        BigDecimal remaining = payment.getAmount().subtract(refunds.sumActive(payment.getId()));
        if (value.compareTo(remaining) > 0) {
            throw new FieldValidationException("amount", remaining.signum() <= 0 ? "This payment has already been fully refunded."
                    : "You can refund at most ₹" + remaining.toPlainString() + " (the rest is already refunded or being refunded).");
        }
        if (payment.getPurpose().isHall()) {
            PartyHallBooking booking = bookings.findByIdForUpdate(payment.getPartyHallBooking().getId()).orElseThrow();
            BookingPayment bp = bookingPayments.findByPaymentId(payment.getId())
                    .orElseThrow(() -> ApiException.conflict("NOT_REFUNDABLE", "This payment has not been recorded on the booking yet."));
            boolean confirmed = booking.getStatus() == PartyHallBookingStatus.CONFIRMED || booking.getStatus() == PartyHallBookingStatus.COMPLETED;
            if (confirmed && booking.getAdvanceRequiredAmount() != null
                    && bookingPayments.sumReceived(booking.getId()).subtract(value).compareTo(booking.getAdvanceRequiredAmount()) < 0) {
                throw ApiException.conflict("REFUND_WOULD_UNDERPAY",
                        "This refund would leave a confirmed booking without its full advance. Cancel the booking first if the advance is to be refunded.");
            }
            bp.setRefundedAmount(bp.getRefundedAmount().add(value));
            bookingPayments.saveAndFlush(bp);
        }
        Refund r = new Refund(payment, value, reason.trim(), key, RefundSource.STAFF);
        r.setInitiatedBy(em.getReference(User.class, staff.userId()));
        refunds.saveAndFlush(r);
        audited(AuditActions.PAYMENT_REFUND_REQUESTED, ActorType.STAFF, staff.userId(), r, null);
        UUID id = r.getId();
        AfterCommit.run(() -> submitQuietly(id));
        return r;
    }

    // ------------------------------------------------------------------ provider submission

    public void submitQuietly(UUID refundId) {
        try {
            submit(refundId);
        } catch (RuntimeException e) {
            log.warn("refund {} could not be submitted yet: {}", refundId, e.getClass().getSimpleName());
        }
    }

    /**
     * Sends a PENDING refund to the provider (once). Holds the refund row lock during the call so two
     * workers can never submit the same refund. Unknown outcomes stay PENDING for the next attempt.
     */
    public void submit(UUID refundId) {
        tx.executeWithoutResult(s -> {
            Refund r = refunds.findByIdForUpdate(refundId).orElse(null);
            if (r == null || r.getStatus() != RefundStatus.PENDING || r.getRazorpayRefundId() != null) return;
            Payment payment = r.getPayment();
            String providerPaymentId = transactions.capturedProviderPaymentIds(payment.getId()).stream().findFirst().orElse(null);
            if (providerPaymentId == null) {
                log.warn("refund {} has no captured provider payment yet", refundId);
                return;
            }
            r.setSubmitAttempts(r.getSubmitAttempts() + 1);
            r.setLastAttemptAt(clock.instant());
            try {
                // Never send again blindly: after an earlier attempt (whose outcome may be unknown), ask Razorpay first.
                ProviderRefund found = r.getSubmitAttempts() > 1
                        ? gateway.fetchRefunds(providerPaymentId).stream().filter(x -> r.receipt().equals(x.receipt())).findFirst().orElse(null)
                        : null;
                ProviderRefund pr = found != null ? found : gateway.createRefund(providerPaymentId, toPaise(r.getAmount()), r.receipt(),
                        Map.of("refund_source", r.getSource().name()), r.providerIdempotencyKey());
                if (pr.amountPaise() >= 0 && pr.amountPaise() != toPaise(r.getAmount())) {
                    log.error("refund {} amount differs at the provider", refundId);
                }
                r.setRazorpayRefundId(pr.id());
                applyStatus(r, pr.status());
            } catch (GatewayException e) {
                if (e.isDefinitive() && e.getMessage() != null && e.getMessage().toLowerCase(java.util.Locale.ROOT).contains("duplicate receipt")) {
                    // Razorpay already has a refund with this receipt (an earlier attempt did reach it): adopt it, never fail it.
                    ProviderRefund existing = findByReceipt(providerPaymentId, r);
                    if (existing != null) {
                        r.setRazorpayRefundId(existing.id());
                        applyStatus(r, existing.status());
                    } else {
                        log.warn("refund {}: provider reports a duplicate receipt but the refund was not found yet; will re-check", refundId);
                    }
                } else if (e.isDefinitive()) {
                    markFailed(r, e.getMessage(), e.getProviderError());
                } else {
                    // Outcome unknown (timeout / 5xx): stays PENDING. The next attempt looks the refund up first.
                    log.warn("refund {} submission outcome unknown; will check the provider before any retry", refundId);
                }
            }
        });
    }

    /** The provider refund with this refund's receipt, or null if not found (or the provider cannot be reached now). */
    private ProviderRefund findByReceipt(String providerPaymentId, Refund r) {
        try {
            return gateway.fetchRefunds(providerPaymentId).stream().filter(x -> r.receipt().equals(x.receipt())).findFirst().orElse(null);
        } catch (GatewayException e) {
            return null;
        }
    }

    // ------------------------------------------------------------------ provider updates (webhook / reconciliation)

    /**
     * Applies a refund as reported by the provider. Matches our refund by provider id, then by receipt;
     * a refund we do not know (made in the Razorpay Dashboard) is recorded as a PROVIDER refund so the
     * totals stay consistent. Returns false when the payment is not ours.
     */
    @Transactional
    public boolean applyProviderRefund(ProviderRefund pr) {
        Refund r = pr.id() == null ? null : refunds.findByRazorpayRefundId(pr.id()).orElse(null);
        if (r == null && pr.receipt() != null) {
            var m = RECEIPT.matcher(pr.receipt());
            if (m.matches()) {
                String hex = m.group(1);
                UUID id = UUID.fromString(hex.replaceFirst("(.{8})(.{4})(.{4})(.{4})(.{12})", "$1-$2-$3-$4-$5"));
                r = refunds.findById(id).orElse(null);
            }
        }
        if (r != null) {
            r = refunds.findByIdForUpdate(r.getId()).orElseThrow();
            if (r.getRazorpayRefundId() == null && pr.id() != null) r.setRazorpayRefundId(pr.id());
            applyStatus(r, pr.status());
            return true;
        }
        if (pr.paymentId() == null || pr.id() == null || pr.amountPaise() <= 0) return false;
        Payment payment = transactions.findFirstByRazorpayPaymentIdOrderByOccurredAtAsc(pr.paymentId()).map(t -> t.getPayment()).orElse(null);
        if (payment == null) return false;
        payment = payments.findByIdForUpdate(payment.getId()).orElseThrow();
        Refund created = new Refund(payment, ProviderEvents.rupees(pr.amountPaise()), "Refund made in the Razorpay Dashboard",
                "provider:" + pr.id(), RefundSource.PROVIDER);
        created.setRazorpayRefundId(pr.id());
        refunds.saveAndFlush(created);
        audited(AuditActions.PAYMENT_REFUND_REQUESTED, ActorType.SYSTEM, null, created, null);
        applyStatus(created, pr.status());
        return true;
    }

    /** Re-checks a PENDING refund: submits it if it never reached the provider, otherwise reads its status. */
    public boolean recheck(UUID refundId) {
        Refund r = refunds.findById(refundId).orElse(null);
        if (r == null || r.getStatus() != RefundStatus.PENDING) return false;
        if (r.getRazorpayRefundId() == null) {
            submit(refundId);
        } else {
            ProviderRefund pr = gateway.fetchRefund(r.getRazorpayRefundId());
            tx.executeWithoutResult(s -> applyProviderRefund(pr));
        }
        return refunds.findById(refundId).map(x -> x.getStatus() != RefundStatus.PENDING).orElse(false);
    }

    private void applyStatus(Refund r, String providerStatus) {
        if ("processed".equals(providerStatus)) markProcessed(r);
        else if ("failed".equals(providerStatus)) markFailed(r, "The payment provider could not process this refund");
    }

    private void markProcessed(Refund r) {
        if (r.getStatus() != RefundStatus.PENDING) return;
        Payment payment = payments.findByIdForUpdate(r.getPayment().getId()).orElseThrow();
        r.setStatus(RefundStatus.PROCESSED);
        r.setProcessedAt(clock.instant());
        BigDecimal refunded = payment.getAmountRefunded().add(r.getAmount());
        payment.setAmountRefunded(refunded);
        payment.setStatus(refunded.compareTo(payment.getAmount()) >= 0 ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED);
        if (payment.getOrder() != null) {
            Order order = orders.findByIdForUpdate(payment.getOrder().getId()).orElseThrow();
            order.setPaymentStatus(payment.getStatus() == PaymentStatus.REFUNDED ? OrderPaymentStatus.REFUNDED : OrderPaymentStatus.PARTIALLY_REFUNDED);
            orderEvents.changed(order, "PAYMENT_CHANGED");
        } else if (r.getSource() == RefundSource.PROVIDER) {
            // Staff refunds were counted on the booking when requested; Dashboard refunds are counted now.
            countOnBooking(payment, r.getAmount());
        }
        refunds.flush();
        payments.flush();
        audited(AuditActions.PAYMENT_REFUND_PROCESSED, ActorType.SYSTEM, null, r, null);
    }

    private void markFailed(Refund r, String reason) {
        markFailed(r, reason, null);
    }

    /** Marks a refund FAILED; keeps the provider's sanitised error detail (code, source, step, reason, field) when given. */
    private void markFailed(Refund r, String reason, ProviderError providerError) {
        if (r.getStatus() != RefundStatus.PENDING) return;
        r.setStatus(RefundStatus.FAILED);
        r.setFailureReason(truncate(reason, 300));
        if (providerError != null && (!providerError.isEmpty() || providerError.httpStatus() != null)) {
            r.setProviderError(mapper.writeValueAsString(providerError.asMap()));
            log.warn("refund {} refused by the payment provider: {}", r.getId(), providerError.summary());
        }
        Payment payment = r.getPayment();
        if (payment.getPurpose().isHall() && r.getSource() == RefundSource.STAFF) {
            bookingPayments.findByPaymentId(payment.getId()).ifPresent(bp -> {
                bp.setRefundedAmount(bp.getRefundedAmount().subtract(r.getAmount()).max(BigDecimal.ZERO.setScale(2)));
                bookingPayments.saveAndFlush(bp);
            });
        }
        refunds.flush();
        audited(AuditActions.PAYMENT_REFUND_FAILED, ActorType.SYSTEM, null, r,
                truncate(providerError == null ? reason : reason + " [" + providerError.summary() + "]", 300));
    }

    private void countOnBooking(Payment payment, BigDecimal amount) {
        PartyHallBooking booking = bookings.findByIdForUpdate(payment.getPartyHallBooking().getId()).orElseThrow();
        bookingPayments.findByPaymentId(payment.getId()).ifPresent(bp -> {
            boolean confirmed = booking.getStatus() == PartyHallBookingStatus.CONFIRMED || booking.getStatus() == PartyHallBookingStatus.COMPLETED;
            BigDecimal after = bookingPayments.sumReceived(booking.getId()).subtract(amount);
            if (confirmed && booking.getAdvanceRequiredAmount() != null && after.compareTo(booking.getAdvanceRequiredAmount()) < 0) {
                // The database would refuse this (ck_phb_confirm_paid). Keep the payment totals right and flag it
                // for staff: the reconciliation summary reports the booking.
                log.error("Dashboard refund leaves confirmed enquiry {} below its advance; not applied to the booking", booking.getEnquiryNumber());
                return;
            }
            bp.setRefundedAmount(bp.getRefundedAmount().add(amount).min(bp.getAmount()));
            bookingPayments.saveAndFlush(bp);
        });
    }

    private void audited(String action, ActorType actor, UUID actorId, Refund r, String failure) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("refundId", r.getId().toString());
        d.put("paymentId", r.getPayment().getId().toString());
        Payment p = r.getPayment();
        if (p.getOrder() != null) d.put("orderNumber", p.getOrder().getOrderNumber());
        if (p.getPartyHallBooking() != null) d.put("enquiryNumber", p.getPartyHallBooking().getEnquiryNumber());
        d.put("amount", r.getAmount().toPlainString());
        d.put("source", r.getSource().name());
        d.put("reason", r.getReason());
        if (r.getRazorpayRefundId() != null) d.put("providerRefundId", r.getRazorpayRefundId());
        if (failure != null) d.put("failure", failure);
        AuditService.AuditEvent ev = AuditService.AuditEvent.of(action, actor, actorId, "refund", r.getId(), d);
        AfterCommit.run(() -> audit.record(ev));
    }

    static long toPaise(BigDecimal amount) {
        return amount.setScale(2, RoundingMode.UNNECESSARY).movePointRight(2).longValueExact();
    }

    static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }

    /** Refunds of a payment, oldest first (views). */
    public List<Refund> forPayment(UUID paymentId) {
        return refunds.findByPaymentIdOrderByCreatedAtAsc(paymentId);
    }

    Instant now() {
        return clock.instant();
    }
}
