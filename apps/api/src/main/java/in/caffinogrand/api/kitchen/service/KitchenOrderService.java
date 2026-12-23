package in.caffinogrand.api.kitchen.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.config.OrderingProperties;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.RateLimitedException;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.marketing.repository.CouponRedemptionRepository;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentMethod;
import in.caffinogrand.api.orders.domain.OrderPaymentStatus;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.orders.domain.PickupDetails;
import in.caffinogrand.api.orders.realtime.OrderEvents;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.orders.service.CustomerOrderService;
import in.caffinogrand.api.orders.service.HandoverCodes;
import in.caffinogrand.api.orders.service.OrderViews;
import in.caffinogrand.api.orders.web.OrderDtos.Board;
import in.caffinogrand.api.orders.web.OrderDtos.PaymentRecord;
import in.caffinogrand.api.orders.web.OrderDtos.StaffOrder;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentMethod;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.service.CounterPaymentService;
import in.caffinogrand.api.payments.service.RefundService;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.domain.RefundSource;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.EntityManager;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Kitchen and counter operations on the orders board. Permissions are checked on the controller
 * (method security) <em>and</em> again here for the actions offered in a detail view, and every
 * change locks the order row first. Allowed transitions:
 *
 * <pre>
 * PLACED    → ACCEPTED   (orders.accept)
 * ACCEPTED  → PREPARING  (orders.prepare)
 * PREPARING → READY      (orders.prepare)
 * READY     → COMPLETED  (orders.hand_over, correct pickup code, order PAID)
 * PLACED / ACCEPTED / PREPARING → REJECTED (orders.reject, with reason)
 * </pre>
 */
@Service
public class KitchenOrderService {

    static final Set<OrderStatus> BOARD_ACTIVE = EnumSet.of(OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY);
    static final Set<OrderStatus> BOARD_CLOSED = EnumSet.of(OrderStatus.COMPLETED, OrderStatus.REJECTED, OrderStatus.CANCELLED);
    static final Set<OrderStatus> REJECTABLE = EnumSet.of(OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING);

    private final OrderRepository orders;
    private final OrderViews views;
    private final HandoverCodes codes;
    private final CounterPaymentService counter;
    private final PaymentRepository payments;
    private final CouponRedemptionRepository redemptions;
    private final RestaurantSettingsRepository settings;
    private final RateLimiter rateLimiter;
    private final OrderingProperties props;
    private final AuditService audit;
    private final OrderEvents events;
    private final EntityManager em;
    private final Clock clock;
    private final RefundService refunds;

    public KitchenOrderService(OrderRepository orders, OrderViews views, HandoverCodes codes, CounterPaymentService counter,
                               PaymentRepository payments, CouponRedemptionRepository redemptions,
                               RestaurantSettingsRepository settings, RateLimiter rateLimiter, OrderingProperties props,
                               AuditService audit, OrderEvents events, EntityManager em, Clock clock, RefundService refunds) {
        this.refunds = refunds;
        this.orders = orders;
        this.views = views;
        this.codes = codes;
        this.counter = counter;
        this.payments = payments;
        this.redemptions = redemptions;
        this.settings = settings;
        this.rateLimiter = rateLimiter;
        this.props = props;
        this.audit = audit;
        this.events = events;
        this.em = em;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ reads

    /** Live orders plus anything closed since the start of today (restaurant time zone). */
    @Transactional(readOnly = true)
    public Board board() {
        RestaurantSettings s = settingsRow();
        ZoneId zone = ZoneId.of(s.getTimezone());
        Instant startOfDay = clock.instant().atZone(zone).toLocalDate().atStartOfDay(zone).toInstant();
        return new Board(s.isAcceptingOrders(),
                orders.findBoard(BOARD_ACTIVE, BOARD_CLOSED, startOfDay).stream().map(views::card).toList());
    }

    @Transactional(readOnly = true)
    public StaffOrder detail(AuthPrincipal staff, long orderNumber) {
        return view(staff, find(orderNumber, false));
    }

    // ------------------------------------------------------------------ kitchen flow

    @Transactional
    public StaffOrder accept(AuthPrincipal staff, long orderNumber) {
        Order o = find(orderNumber, true);
        require(o, OrderStatus.PLACED, "accept");
        o.setAcceptedAt(clock.instant());
        o.transitionTo(OrderStatus.ACCEPTED, ActorType.STAFF, user(staff), null);
        return changed(staff, o, AuditActions.ORDER_ACCEPTED, Map.of());
    }

    @Transactional
    public StaffOrder startPreparing(AuthPrincipal staff, long orderNumber) {
        Order o = find(orderNumber, true);
        require(o, OrderStatus.ACCEPTED, "start preparing");
        o.transitionTo(OrderStatus.PREPARING, ActorType.STAFF, user(staff), null);
        return changed(staff, o, AuditActions.ORDER_PREPARING, Map.of());
    }

    @Transactional
    public StaffOrder markReady(AuthPrincipal staff, long orderNumber) {
        Order o = find(orderNumber, true);
        require(o, OrderStatus.PREPARING, "mark ready");
        o.setReadyAt(clock.instant());
        o.transitionTo(OrderStatus.READY, ActorType.STAFF, user(staff), null);
        return changed(staff, o, AuditActions.ORDER_READY, Map.of());
    }

    @Transactional
    public StaffOrder reject(AuthPrincipal staff, long orderNumber, String reason) {
        // Lock the online payment (if any) before the order: the same lock order as PaymentEventProcessor.
        Payment onlinePayment = payments.findOnlineForOrderNumberForUpdate(orderNumber).orElse(null);
        Order o = find(orderNumber, true);
        if (!REJECTABLE.contains(o.getStatus())) {
            throw ApiException.conflict("INVALID_TRANSITION", "Only new or in-progress orders can be rejected.");
        }
        Instant now = clock.instant();
        o.setCancelledAt(now);
        o.setCancellationReason(reason.trim());
        o.transitionTo(OrderStatus.REJECTED, ActorType.STAFF, user(staff), reason.trim());
        CustomerOrderService.reverseCoupon(o, now, redemptions);
        // A paid online order is refunded in full automatically (approved design); counter payments are refunded at the counter.
        if (onlinePayment != null && (onlinePayment.getStatus() == PaymentStatus.CAPTURED || onlinePayment.getStatus() == PaymentStatus.PARTIALLY_REFUNDED)) {
            refunds.createSystemRefund(onlinePayment, RefundSource.ORDER_REJECTED, "Order rejected: " + reason.trim(), staff.userId());
        }
        return changed(staff, o, AuditActions.ORDER_REJECTED, Map.of("reason", reason.trim()));
    }

    // ------------------------------------------------------------------ counter

    @Transactional
    public StaffOrder collectPayment(AuthPrincipal staff, long orderNumber, BigDecimal amount, String method) {
        Order o = find(orderNumber, true);
        PaymentMethod m = method == null || method.isBlank() ? PaymentMethod.CASH : parseCounterMethod(method);
        Payment p = counter.collect(o, amount, m, user(staff));
        return changed(staff, o, AuditActions.PAYMENT_COUNTER_COLLECTED,
                Map.of("paymentId", p.getId().toString(), "amount", p.getAmount().toPlainString(), "method", m.name()));
    }

    /**
     * Verifies the customer's pickup code and completes the order. Wrong codes are counted on the
     * order and audited; the transaction still commits so the count is kept (noRollbackFor).
     */
    @Transactional(noRollbackFor = HandoverRejected.class)
    public StaffOrder handOver(AuthPrincipal staff, long orderNumber, String code) {
        Order o = find(orderNumber, true);
        PickupDetails pickup = o.getPickupDetails();
        if (o.getStatus() == OrderStatus.COMPLETED || (pickup != null && pickup.getHandedOverAt() != null)) {
            throw ApiException.conflict("ALREADY_HANDED_OVER", "This order has already been handed over.");
        }
        require(o, OrderStatus.READY, "hand over");
        if (o.getPaymentStatus() != OrderPaymentStatus.PAID && o.getPaymentStatus() != OrderPaymentStatus.PARTIALLY_REFUNDED) {
            throw ApiException.conflict("PAYMENT_REQUIRED",
                    o.getPaymentMethod() == OrderPaymentMethod.PAY_AT_PICKUP
                            ? "Collect the payment before handing over this order."
                            : "This order has not been paid yet.");
        }
        try {
            rateLimiter.consume("handover", o.getId().toString(), props.handoverMaxAttempts(), props.handoverAttemptWindow());
        } catch (RateLimitedException e) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "HANDOVER_LOCKED",
                    "Too many wrong codes for this order. Please ask a manager.");
        }
        if (!codes.matches(o.getId(), code)) {
            pickup.setHandoverFailedAttempts(pickup.getHandoverFailedAttempts() + 1);
            AuditService.AuditEvent e = AuditService.AuditEvent.of(AuditActions.ORDER_HANDOVER_FAILED, ActorType.STAFF,
                    staff.userId(), "order", o.getId(),
                    Map.of("orderNumber", o.getOrderNumber(), "failedAttempts", pickup.getHandoverFailedAttempts()));
            AfterCommit.run(() -> audit.record(e));
            throw new HandoverRejected();
        }
        Instant now = clock.instant();
        pickup.setHandedOverAt(now);
        pickup.setHandedOverBy(user(staff));
        o.setCompletedAt(now);
        o.transitionTo(OrderStatus.COMPLETED, ActorType.STAFF, user(staff), "Pickup code verified");
        return changed(staff, o, AuditActions.ORDER_HANDED_OVER, Map.of());
    }

    /** Wrong pickup code (422); the failed attempt is still recorded. */
    public static class HandoverRejected extends ApiException {
        public HandoverRejected() {
            super(HttpStatus.UNPROCESSABLE_ENTITY, "HANDOVER_CODE_INVALID", "That pickup code is not correct.");
        }
    }

    // ------------------------------------------------------------------ pause / resume

    @Transactional
    public boolean setAcceptingOrders(AuthPrincipal staff, boolean accepting) {
        RestaurantSettings s = settingsRow();
        if (s.isAcceptingOrders() != accepting) {
            s.setAcceptingOrders(accepting);
            AuditService.AuditEvent e = AuditService.AuditEvent.of(accepting ? AuditActions.ORDERING_RESUMED : AuditActions.ORDERING_PAUSED,
                    ActorType.STAFF, staff.userId(), "restaurant_settings", s.getId(), Map.of("acceptingOrders", accepting));
            AfterCommit.run(() -> audit.record(e));
        }
        return s.isAcceptingOrders();
    }

    @Transactional(readOnly = true)
    public boolean acceptingOrders() {
        return settingsRow().isAcceptingOrders();
    }

    // ------------------------------------------------------------------ helpers

    private RestaurantSettings settingsRow() {
        return settings.findSingleton().orElseThrow(() -> ApiException.notFound("Restaurant settings"));
    }

    private Order find(long orderNumber, boolean lock) {
        return (lock ? orders.findByOrderNumberForUpdate(orderNumber) : orders.findByOrderNumber(orderNumber))
                .filter(o -> o.getStatus() != OrderStatus.PENDING_PAYMENT)
                .orElseThrow(() -> ApiException.notFound("Order"));
    }

    private static void require(Order o, OrderStatus expected, String action) {
        if (o.getStatus() != expected) {
            throw ApiException.conflict("INVALID_TRANSITION",
                    "Cannot " + action + " an order that is " + o.getStatus().name().toLowerCase(Locale.ROOT).replace('_', ' ') + ".");
        }
    }

    private User user(AuthPrincipal staff) {
        return em.getReference(User.class, staff.userId());
    }

    private static PaymentMethod parseCounterMethod(String method) {
        try {
            return PaymentMethod.valueOf(method.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PAYMENT_METHOD", "Choose cash or UPI at the counter.");
        }
    }

    private StaffOrder changed(AuthPrincipal staff, Order o, String action, Map<String, ?> extra) {
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("orderNumber", o.getOrderNumber());
        details.put("status", o.getStatus().name());
        details.put("paymentStatus", o.getPaymentStatus().name());
        details.putAll(extra);
        AuditService.AuditEvent e = AuditService.AuditEvent.of(action, ActorType.STAFF, staff.userId(), "order", o.getId(), details);
        AfterCommit.run(() -> audit.record(e));
        events.changed(o, action.startsWith("payment") ? "PAYMENT_CHANGED" : "STATUS_CHANGED");
        return view(staff, o);
    }

    private StaffOrder view(AuthPrincipal staff, Order o) {
        List<PaymentRecord> paymentRecords = payments.findByOrderIdOrderByCreatedAtAsc(o.getId()).stream()
                .map(p -> new PaymentRecord(p.getMethod().name(), p.getStatus().name(), OrderViews.money(p.getAmount()),
                        p.getCollectedAt() != null ? p.getCollectedAt() : p.getCapturedAt(), views.staffName(p.getCollectedBy())))
                .toList();
        return new StaffOrder(o.getOrderNumber(), o.getStatus().name(), o.getPaymentStatus().name(), o.getPaymentMethod().name(),
                o.getFulfilmentType().name(), o.getCustomerName(), o.getCustomerPhoneE164(), views.lines(o), views.charges(o),
                o.getCouponCode(), o.getKitchenNote(), o.getPlacedAt(), o.getScheduledFor(), o.getEstimatedReadyAt(),
                o.getCancelledAt(), o.getCancellationReason(), views.pickup(o), views.timeline(o), paymentRecords,
                allowedActions(staff, o));
    }

    /** Actions this staff member may take on the order in its current state. */
    static List<String> allowedActions(AuthPrincipal staff, Order o) {
        List<String> out = new ArrayList<>();
        OrderStatus s = o.getStatus();
        if (s == OrderStatus.PLACED && staff.hasPermission("orders.accept")) out.add("ACCEPT");
        if (s == OrderStatus.ACCEPTED && staff.hasPermission("orders.prepare")) out.add("START_PREPARING");
        if (s == OrderStatus.PREPARING && staff.hasPermission("orders.prepare")) out.add("MARK_READY");
        if (REJECTABLE.contains(s) && staff.hasPermission("orders.reject")) out.add("REJECT");
        boolean open = !s.isTerminal();
        if (open && o.getPaymentMethod() == OrderPaymentMethod.PAY_AT_PICKUP && o.getPaymentStatus() != OrderPaymentStatus.PAID
                && staff.hasPermission("orders.collect_payment")) out.add("COLLECT_PAYMENT");
        if (s == OrderStatus.READY && o.getPaymentStatus() == OrderPaymentStatus.PAID && staff.hasPermission("orders.hand_over")) {
            out.add("HAND_OVER");
        }
        return out;
    }
}
