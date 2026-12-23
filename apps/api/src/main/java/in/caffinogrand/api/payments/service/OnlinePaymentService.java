package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentMethod;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus;
import in.caffinogrand.api.partyhall.repository.BookingPaymentRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentEventSource;
import in.caffinogrand.api.payments.domain.PaymentPurpose;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.razorpay.RazorpayProperties;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.web.PaymentDtos.CheckoutSession;
import in.caffinogrand.api.payments.web.PaymentDtos.HallAttemptInProgress;
import in.caffinogrand.api.payments.web.PaymentDtos.HallOnlinePayment;
import in.caffinogrand.api.payments.web.PaymentDtos.Prefill;
import in.caffinogrand.api.payments.web.PaymentDtos.VerifyRequest;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Customer online payments: opening Razorpay Checkout for a food order or a party hall advance /
 * balance, and handling the Checkout result.
 *
 * <p>The Checkout result is never trusted on its own. Its signature is verified, and then the payment
 * is read from the Razorpay API; only what the provider reports is applied (through
 * {@link PaymentEventProcessor}). If the provider cannot be reached, nothing changes and the customer
 * sees "confirming payment"; the webhook or reconciliation completes it.
 */
@Service
public class OnlinePaymentService {

    private static final Logger log = LoggerFactory.getLogger(OnlinePaymentService.class);
    public static final String BUSINESS_NAME = "Caffino Grand";
    static final Set<PartyHallBookingStatus> ADVANCE_STATUSES = EnumSet.of(PartyHallBookingStatus.QUOTED, PartyHallBookingStatus.APPROVED);
    static final Set<PartyHallBookingStatus> BALANCE_STATUSES = EnumSet.of(PartyHallBookingStatus.CONFIRMED, PartyHallBookingStatus.COMPLETED);

    private final PaymentGateway gateway;
    private final PaymentEventProcessor processor;
    private final PaymentRepository payments;
    private final OrderRepository orders;
    private final PartyHallBookingRepository bookings;
    private final BookingPaymentRepository bookingPayments;
    private final RestaurantSettingsRepository settings;
    private final RateLimiter rateLimiter;
    private final AuditService audit;
    private final PaymentsProperties props;
    private final RazorpayProperties razorpay;
    private final TransactionTemplate tx;
    private final Clock clock;

    public OnlinePaymentService(PaymentGateway gateway, PaymentEventProcessor processor, PaymentRepository payments,
                                OrderRepository orders, PartyHallBookingRepository bookings, BookingPaymentRepository bookingPayments,
                                RestaurantSettingsRepository settings, RateLimiter rateLimiter, AuditService audit,
                                PaymentsProperties props, RazorpayProperties razorpay, TransactionTemplate tx, Clock clock) {
        this.gateway = gateway;
        this.processor = processor;
        this.payments = payments;
        this.orders = orders;
        this.bookings = bookings;
        this.bookingPayments = bookingPayments;
        this.settings = settings;
        this.rateLimiter = rateLimiter;
        this.audit = audit;
        this.props = props;
        this.razorpay = razorpay;
        this.tx = tx;
        this.clock = clock;
    }

    /** Online payment is offered: a provider is configured and the restaurant has online payment switched on. */
    public boolean available() {
        return gateway.isAvailable() && settings.findSingleton().map(s -> s.isOnlinePaymentEnabled()).orElse(false);
    }

    public boolean testMode() {
        return "TEST".equals(gateway.mode());
    }

    public Instant payBy(Order o) {
        return o.getCreatedAt() == null ? null : o.getCreatedAt().plus(props.pendingOrderWindow());
    }

    // ------------------------------------------------------------------ food orders

    /** Opens (or re-opens, for a retry) Checkout for an unpaid online order. Retries reuse the same Razorpay order. */
    public CheckoutSession startOrder(AuthPrincipal me, long orderNumber) {
        rateLimiter.consume("payment-start", me.profileId().toString(), 20, Duration.ofMinutes(10));
        return tx.execute(s -> {
            Order o = ownedOrder(me, orderNumber, true);
            if (o.getPaymentMethod() != OrderPaymentMethod.ONLINE) throw ApiException.conflict("NOT_ONLINE", "This order is paid at pickup.");
            if (o.getStatus() != OrderStatus.PENDING_PAYMENT) {
                throw ApiException.conflict("NOT_AWAITING_PAYMENT", o.getStatus() == OrderStatus.CANCELLED
                        ? "This order was cancelled because payment was not completed in time. Please place a new order."
                        : "This order does not need a payment.");
            }
            if (!payBy(o).isAfter(clock.instant())) {
                throw ApiException.conflict("PAYMENT_WINDOW_CLOSED", "The time to pay for this order has ended. Please place a new order.");
            }
            if (!gateway.isAvailable()) throw ApiException.conflict("ONLINE_PAYMENT_UNAVAILABLE", "Online payment is not available right now.");
            Payment p = payments.findOnlineForOrder(o.getId())
                    .orElseThrow(() -> ApiException.conflict("PAYMENT_NOT_STARTED", "No online payment exists for this order."));
            checkPayable(p);
            Customer c = o.getCustomer();
            return session(p, "Order #" + o.getOrderNumber(), new Prefill(o.getCustomerName(), o.getCustomerPhoneE164(),
                    c == null ? null : c.getEmail()), payBy(o));
        });
    }

    public void verifyOrder(AuthPrincipal me, long orderNumber, VerifyRequest req) {
        rateLimiter.consume("payment-verify", me.profileId().toString(), 30, Duration.ofMinutes(10));
        Payment p = tx.execute(s -> {
            Order o = ownedOrder(me, orderNumber, false);
            return payments.findOnlineForOrder(o.getId()).orElseThrow(() -> ApiException.notFound("Payment"));
        });
        verify(me, p, req);
    }

    // ------------------------------------------------------------------ party hall

    /** What the customer can pay online for an enquiry right now (null when nothing). */
    public HallOnlinePayment hallOption(PartyHallBooking b) {
        if (!available()) return null;
        Due due = due(b);
        if (due == null) return null;
        boolean processing = payments.findByPartyHallBookingIdOrderByCreatedAtAsc(b.getId()).stream()
                .anyMatch(p -> p.getStatus() == PaymentStatus.AUTHORIZED);
        return new HallOnlinePayment(true, due.purpose() == PaymentPurpose.PARTY_HALL_ADVANCE ? "ADVANCE" : "BALANCE",
                Money.round(due.amount()).toPlainString(), processing, testMode());
    }

    public CheckoutSession startHall(AuthPrincipal me, long enquiryNumber, String kind) {
        rateLimiter.consume("payment-start", me.profileId().toString(), 20, Duration.ofMinutes(10));
        return tx.execute(s -> {
            PartyHallBooking b = ownedBooking(me, enquiryNumber, true);
            if (!available()) throw ApiException.conflict("ONLINE_PAYMENT_UNAVAILABLE", "Online payment is not available right now.");
            Due due = due(b);
            PaymentPurpose wanted = "BALANCE".equals(kind) ? PaymentPurpose.PARTY_HALL_BALANCE : PaymentPurpose.PARTY_HALL_ADVANCE;
            if (due == null || due.purpose() != wanted) {
                throw ApiException.conflict("NOTHING_TO_PAY", wanted == PaymentPurpose.PARTY_HALL_ADVANCE
                        ? "There is no advance to pay online for this enquiry right now."
                        : "There is no balance to pay online for this booking right now.");
            }
            List<Payment> open = payments.findByPartyHallBookingIdAndStatusIn(b.getId(), EnumSet.of(PaymentStatus.CREATED, PaymentStatus.FAILED));
            if (payments.findByPartyHallBookingIdOrderByCreatedAtAsc(b.getId()).stream().anyMatch(p -> p.getStatus() == PaymentStatus.AUTHORIZED)) {
                throw ApiException.conflict("PAYMENT_PROCESSING", "A payment for this enquiry is being confirmed. Please check again in a few minutes.");
            }
            // Every "Pay" gets a fresh Razorpay order for the amount due right now; any earlier attempt is closed.
            // So Checkout can never be reopened with an amount that is no longer due (staff may have recorded a
            // payment, re-quoted or confirmed since). Checkout itself closes after HALL_CHECKOUT_WINDOW.
            for (Payment old : open) old.setStatus(PaymentStatus.CANCELLED);
            payments.flush();
            Payment p = Payment.forHall(b, wanted, due.amount(), "hall:" + UUID.randomUUID());
            p.setRazorpayOrderId(gateway.createProviderOrder(p)); // required before insert (ck_pay_razorpay_ref)
            payments.saveAndFlush(p);
            AuditService.AuditEvent ev = AuditService.AuditEvent.of(AuditActions.PAYMENT_ONLINE_STARTED, ActorType.CUSTOMER, me.userId(),
                    "payment", p.getId(), Map.of("enquiryNumber", b.getEnquiryNumber(), "purpose", wanted.name(),
                            "amount", p.getAmount().toPlainString(), "closedEarlierAttempts", open.size()));
            AfterCommit.run(() -> audit.record(ev));
            String what = wanted == PaymentPurpose.PARTY_HALL_ADVANCE ? "Party hall advance" : "Party hall balance";
            return session(p, what + " · Enquiry #" + b.getEnquiryNumber(),
                    new Prefill(b.getContactName(), b.getContactPhoneE164(), b.getContactEmail()), clock.instant().plus(HALL_CHECKOUT_WINDOW));
        });
    }

    public void verifyHall(AuthPrincipal me, long enquiryNumber, VerifyRequest req) {
        rateLimiter.consume("payment-verify", me.profileId().toString(), 30, Duration.ofMinutes(10));
        Payment p = tx.execute(s -> {
            PartyHallBooking b = ownedBooking(me, enquiryNumber, false);
            return payments.findByRazorpayOrderId(req.razorpayOrderId())
                    .filter(x -> x.getPartyHallBooking() != null && x.getPartyHallBooking().getId().equals(b.getId()))
                    .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "PAYMENT_MISMATCH", "This payment does not belong to this enquiry."));
        });
        verify(me, p, req);
    }

    record Due(PaymentPurpose purpose, BigDecimal amount) {
    }

    /** How long a party hall Checkout stays open (Razorpay Checkout "timeout"); a new Pay starts a new order. */
    public static final Duration HALL_CHECKOUT_WINDOW = Duration.ofMinutes(10);

    /**
     * Staff view: an online hall payment that may still complete — Checkout opened within the last
     * {@link #HALL_CHECKOUT_WINDOW}, or authorised and being captured. Recording a manual payment closes
     * the online attempt, but a customer already on the payment screen could still finish in that moment.
     */
    public HallAttemptInProgress hallInProgress(PartyHallBooking b) {
        Instant cutoff = clock.instant().minus(HALL_CHECKOUT_WINDOW);
        return payments.findByPartyHallBookingIdOrderByCreatedAtAsc(b.getId()).stream()
                .filter(p -> p.getStatus() == PaymentStatus.AUTHORIZED
                        || (p.getStatus() == PaymentStatus.CREATED && p.getCreatedAt() != null && p.getCreatedAt().isAfter(cutoff)))
                .reduce((a, x) -> x)
                .map(p -> new HallAttemptInProgress(p.getPurpose() == PaymentPurpose.PARTY_HALL_BALANCE ? "BALANCE" : "ADVANCE",
                        p.getAmount().toPlainString(), p.getStatus().name(), p.getCreatedAt(),
                        p.getCreatedAt() == null ? null : p.getCreatedAt().plus(HALL_CHECKOUT_WINDOW)))
                .orElse(null);
    }

    /** Advance still due (quoted / held), or the balance of the quoted total once confirmed. */
    Due due(PartyHallBooking b) {
        BigDecimal received = bookingPayments.sumReceived(b.getId());
        if (ADVANCE_STATUSES.contains(b.getStatus()) && b.getAdvanceRequiredAmount() != null) {
            BigDecimal left = b.getAdvanceRequiredAmount().subtract(received);
            if (left.signum() > 0) return new Due(PaymentPurpose.PARTY_HALL_ADVANCE, Money.round(left));
        }
        if (BALANCE_STATUSES.contains(b.getStatus()) && b.getQuotedAmount() != null) {
            BigDecimal left = b.getQuotedAmount().subtract(received);
            if (left.signum() > 0) return new Due(PaymentPurpose.PARTY_HALL_BALANCE, Money.round(left));
        }
        return null;
    }

    // ------------------------------------------------------------------ shared

    private void verify(AuthPrincipal me, Payment p, VerifyRequest req) {
        if (!req.razorpayOrderId().equals(p.getRazorpayOrderId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "PAYMENT_MISMATCH", "This payment does not belong to this order.");
        }
        if (!gateway.verifyCheckoutSignature(req.razorpayOrderId(), req.razorpayPaymentId(), req.razorpaySignature())) {
            AuditService.AuditEvent ev = AuditService.AuditEvent.of(AuditActions.PAYMENT_SIGNATURE_REJECTED, ActorType.CUSTOMER, me.userId(),
                    "payment", p.getId(), Map.of("providerPaymentId", req.razorpayPaymentId()));
            audit.record(ev);
            throw new ApiException(HttpStatus.BAD_REQUEST, "SIGNATURE_INVALID", "We could not verify this payment. If money was taken, it will be confirmed or refunded automatically.");
        }
        // The signature only proves the ids came from Checkout. Status and amount come from Razorpay itself.
        ProviderPayment pp;
        try {
            pp = gateway.fetchPayment(req.razorpayPaymentId());
        } catch (GatewayException e) {
            log.info("payment {} could not be confirmed with the provider yet; webhook / reconciliation will finish it", p.getId());
            return;
        }
        if (pp.orderId() == null || !pp.orderId().equals(p.getRazorpayOrderId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "PAYMENT_MISMATCH", "This payment does not belong to this order.");
        }
        VerifiedPaymentEvent event = ProviderEvents.fromStatus(pp, PaymentEventSource.CHECKOUT_CALLBACK, clock.instant());
        if (event != null) processor.apply(event);
    }

    /**
     * Re-reads every provider payment made against this payment's Razorpay order and applies them, oldest
     * first (reconciliation, re-check, pending-order expiry). Returns how many changed something here.
     */
    public int syncWithProvider(UUID paymentId) {
        Payment p = payments.findById(paymentId).orElse(null);
        if (p == null || p.getRazorpayOrderId() == null) return 0;
        List<ProviderPayment> found = gateway.fetchOrderPayments(p.getRazorpayOrderId());
        int applied = 0;
        Instant now = clock.instant();
        for (ProviderPayment pp : found.stream().sorted(Comparator.comparing(x -> x.createdAt() == null ? Instant.EPOCH : x.createdAt())).toList()) {
            // An authorised payment may also have been captured: apply both steps in order.
            VerifiedPaymentEvent event = ProviderEvents.fromStatus(pp, PaymentEventSource.RECONCILIATION, now);
            if (event == null) continue;
            if (processor.apply(event) == PaymentEventProcessor.Outcome.APPLIED) applied++;
        }
        return applied;
    }

    private void checkPayable(Payment p) {
        if (PaymentStatus.CAPTURED_STATES.contains(p.getStatus())) throw ApiException.conflict("ALREADY_PAID", "This order has already been paid.");
        if (p.getStatus() == PaymentStatus.AUTHORIZED) {
            throw ApiException.conflict("PAYMENT_PROCESSING", "Your payment is being confirmed. Please wait a moment.");
        }
        if (p.getStatus() == PaymentStatus.CANCELLED) throw ApiException.conflict("PAYMENT_WINDOW_CLOSED", "This payment can no longer be completed.");
    }

    private CheckoutSession session(Payment p, String description, Prefill prefill, Instant expiresAt) {
        return new CheckoutSession(gateway.provider(), gateway.mode(), gateway.publicKeyId(), p.getRazorpayOrderId(),
                Money.toPaise(p.getAmount()), p.getAmount().toPlainString(), p.getCurrency(), BUSINESS_NAME, description, prefill,
                razorpay.allowWallets(), expiresAt);
    }

    private Order ownedOrder(AuthPrincipal me, long n, boolean lock) {
        return (lock ? orders.findByOrderNumberForUpdate(n) : orders.findByOrderNumber(n))
                .filter(o -> o.getCustomer() != null && o.getCustomer().getId().equals(me.profileId()))
                .orElseThrow(() -> ApiException.notFound("Order"));
    }

    private PartyHallBooking ownedBooking(AuthPrincipal me, long n, boolean lock) {
        return (lock ? bookings.findByEnquiryNumberForUpdate(n) : bookings.findByEnquiryNumber(n))
                .filter(b -> b.getCustomer() != null && b.getCustomer().getId().equals(me.profileId()))
                .orElseThrow(() -> ApiException.notFound("Enquiry"));
    }
}
