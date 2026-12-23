package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.marketing.domain.RedemptionStatus;
import in.caffinogrand.api.marketing.repository.CouponRedemptionRepository;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentStatus;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.orders.domain.PickupMethod;
import in.caffinogrand.api.orders.realtime.OrderEvents;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.orders.web.OrderDtos.CustomerOrder;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.service.OrderPaymentViews;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * The customer's own orders. Every lookup is by order number <em>and</em> the session's customer id;
 * someone else's order answers 404 (not 403), so order numbers cannot be probed.
 */
@Service
public class CustomerOrderService {

    /** The pickup code is shown while the order can still be collected. */
    static final Set<OrderStatus> CODE_VISIBLE = EnumSet.of(OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY);

    private final OrderRepository orders;
    private final OrderViews views;
    private final HandoverCodes codes;
    private final CouponRedemptionRepository redemptions;
    private final RateLimiter rateLimiter;
    private final AuditService audit;
    private final OrderEvents events;
    private final Clock clock;
    private final PaymentRepository payments;
    private final OrderPaymentViews paymentViews;

    public CustomerOrderService(OrderRepository orders, OrderViews views, HandoverCodes codes,
                                CouponRedemptionRepository redemptions, RateLimiter rateLimiter, AuditService audit,
                                OrderEvents events, Clock clock, PaymentRepository payments, OrderPaymentViews paymentViews) {
        this.payments = payments;
        this.paymentViews = paymentViews;
        this.orders = orders;
        this.views = views;
        this.codes = codes;
        this.redemptions = redemptions;
        this.rateLimiter = rateLimiter;
        this.audit = audit;
        this.events = events;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public CustomerOrder detail(AuthPrincipal me, long orderNumber) {
        return view(owned(orders.findByOrderNumber(orderNumber).orElse(null), me));
    }

    @Transactional
    public CustomerOrder cancel(AuthPrincipal me, long orderNumber, String reason) {
        rateLimiter.consume("order-customer-action", me.profileId().toString(), 10, Duration.ofMinutes(10));
        // Lock the online payment (if any) before the order: the same order as PaymentEventProcessor.
        payments.findOnlineForOrderNumberForUpdate(orderNumber);
        Order o = owned(orders.findByOrderNumberForUpdate(orderNumber).orElse(null), me);
        if (!canCancel(o)) {
            throw ApiException.conflict("CANNOT_CANCEL",
                    "This order can no longer be cancelled online. Please call the restaurant.");
        }
        Instant now = clock.instant();
        o.setCancelledAt(now);
        o.setCancellationReason(reason == null || reason.isBlank() ? "Cancelled by customer" : reason.trim());
        o.transitionTo(OrderStatus.CANCELLED, ActorType.CUSTOMER, o.getCustomer().getUser(), o.getCancellationReason());
        reverseCoupon(o, now, redemptions);
        // An unpaid online attempt is closed; money that still arrives later is refunded automatically.
        payments.findOnlineForOrder(o.getId()).filter(p -> p.getStatus() == PaymentStatus.CREATED || p.getStatus() == PaymentStatus.FAILED)
                .ifPresent(p -> p.setStatus(PaymentStatus.CANCELLED));
        record(me, AuditActions.ORDER_CANCELLED, o);
        events.changed(o, "STATUS_CHANGED");
        return view(o);
    }

    /** Drive-in "I've arrived": allowed once the order is ready (design), recorded once. */
    @Transactional
    public CustomerOrder arrived(AuthPrincipal me, long orderNumber) {
        rateLimiter.consume("order-customer-action", me.profileId().toString(), 10, Duration.ofMinutes(10));
        Order o = owned(orders.findByOrderNumberForUpdate(orderNumber).orElse(null), me);
        if (!canNotifyArrival(o)) {
            throw ApiException.conflict("CANNOT_NOTIFY_ARRIVAL", "You can tell us you've arrived once your drive-in order is ready.");
        }
        if (o.getPickupDetails().getCustomerArrivedAt() == null) {
            o.getPickupDetails().setCustomerArrivedAt(clock.instant());
            record(me, AuditActions.ORDER_CUSTOMER_ARRIVED, o);
            events.changed(o, "ARRIVED");
        }
        return view(o);
    }

    /** Releases the coupon use of a cancelled or rejected order so it no longer counts towards limits. */
    public static void reverseCoupon(Order o, Instant now, CouponRedemptionRepository redemptions) {
        redemptions.findByOrderId(o.getId()).filter(r -> r.getStatus() == RedemptionStatus.APPLIED).ifPresent(r -> {
            r.setStatus(RedemptionStatus.REVERSED);
            r.setReversedAt(now);
        });
    }

    private static Order owned(Order o, AuthPrincipal me) {
        if (o == null || o.getCustomer() == null || !o.getCustomer().getId().equals(me.profileId())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Order not found");
        }
        return o;
    }

    private static boolean canCancel(Order o) {
        return (o.getStatus() == OrderStatus.PLACED || o.getStatus() == OrderStatus.PENDING_PAYMENT)
                && o.getPaymentStatus() != OrderPaymentStatus.PAID && o.getPaymentStatus() != OrderPaymentStatus.AUTHORIZED;
    }

    private static boolean canNotifyArrival(Order o) {
        return o.getPickupDetails() != null && o.getPickupDetails().getMethod() == PickupMethod.DRIVE_IN
                && o.getStatus() == OrderStatus.READY;
    }

    private CustomerOrder view(Order o) {
        String code = CODE_VISIBLE.contains(o.getStatus()) ? codes.codeFor(o.getId()) : null;
        return new CustomerOrder(o.getOrderNumber(), o.getStatus().name(), o.getPaymentStatus().name(),
                o.getPaymentMethod().name(), o.getFulfilmentType().name(), o.getCustomerName(), views.lines(o),
                views.charges(o), o.getCouponCode(), o.getKitchenNote(), o.getPlacedAt(), o.getScheduledFor(),
                o.getEstimatedReadyAt(), o.getCancelledAt(), o.getCancellationReason(), views.pickup(o),
                views.timeline(o), code, canCancel(o), canNotifyArrival(o), paymentViews.info(o));
    }

    private void record(AuthPrincipal me, String action, Order o) {
        AuditService.AuditEvent e = AuditService.AuditEvent.of(action, ActorType.CUSTOMER, me.userId(), "order", o.getId(),
                Map.of("orderNumber", o.getOrderNumber(), "status", o.getStatus().name()));
        AfterCommit.run(() -> audit.record(e));
    }
}
