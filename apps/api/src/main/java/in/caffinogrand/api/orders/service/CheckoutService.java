package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.customers.repository.CustomerRepository;
import in.caffinogrand.api.marketing.domain.CouponRedemption;
import in.caffinogrand.api.marketing.repository.CouponRedemptionRepository;
import in.caffinogrand.api.menu.domain.MenuCustomization;
import in.caffinogrand.api.menu.domain.MenuItem;
import in.caffinogrand.api.orders.domain.FulfilmentType;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderItem;
import in.caffinogrand.api.orders.domain.OrderItemCustomization;
import in.caffinogrand.api.orders.domain.OrderPaymentMethod;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.orders.domain.PickupDetails;
import in.caffinogrand.api.orders.domain.PickupMethod;
import in.caffinogrand.api.orders.domain.VehicleType;
import in.caffinogrand.api.orders.realtime.OrderEvents;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.orders.web.OrderDtos.PlaceOrderRequest;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentMethod;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.service.GatewayException;
import in.caffinogrand.api.payments.service.PaymentGateway;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Places orders. Every check is done on the server, inside one database transaction:
 * customer and session, ordering open, fulfilment and payment method allowed, live menu prices
 * and availability, options, minimum order, coupon (row-locked), pickup slot, and the total the
 * customer saw. The order, its lines, price snapshots, pickup details, coupon redemption and the
 * first status-history row are written together.
 *
 * <p><b>Idempotency.</b> The client sends an {@code Idempotency-Key}. The key and a fingerprint of
 * the request are stored on the order (unique key). Repeating the same request returns the same
 * order; reusing the key for a different request is refused. Two identical requests racing each
 * other are resolved by the unique index: the loser reads back the winner's order.
 */
@Service
public class CheckoutService {

    private static final Pattern IDEMPOTENCY_KEY = Pattern.compile("^[A-Za-z0-9_-]{16,64}$");
    private static final Pattern VEHICLE_NUMBER = Pattern.compile("^[A-Z0-9][A-Z0-9 -]{2,18}[A-Z0-9]$");
    private static final Pattern NAME = Pattern.compile("^[\\p{L}][\\p{L} .'-]{0,118}[\\p{L}.]$|^[\\p{L}]$");

    private final OrderingRules rules;
    private final OrderPricing pricing;
    private final OrderRepository orders;
    private final CustomerRepository customers;
    private final CouponRedemptionRepository redemptions;
    private final PaymentRepository payments;
    private final PaymentGateway gateway;
    private final RateLimiter rateLimiter;
    private final AuditService audit;
    private final OrderEvents events;
    private final CartService carts;
    private final TransactionTemplate tx;
    private final ObjectMapper mapper;

    public CheckoutService(OrderingRules rules, OrderPricing pricing, OrderRepository orders, CustomerRepository customers,
                           CouponRedemptionRepository redemptions, PaymentRepository payments, PaymentGateway gateway,
                           RateLimiter rateLimiter, AuditService audit, OrderEvents events, CartService carts,
                           TransactionTemplate tx, ObjectMapper mapper) {
        this.rules = rules;
        this.pricing = pricing;
        this.orders = orders;
        this.customers = customers;
        this.redemptions = redemptions;
        this.payments = payments;
        this.gateway = gateway;
        this.rateLimiter = rateLimiter;
        this.audit = audit;
        this.events = events;
        this.carts = carts;
        this.tx = tx;
        this.mapper = mapper;
    }

    public record Result(long orderNumber, boolean created) {
    }

    public Result place(AuthPrincipal me, String idempotencyKey, PlaceOrderRequest req) {
        if (idempotencyKey == null || !IDEMPOTENCY_KEY.matcher(idempotencyKey).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_REQUIRED",
                    "Missing or invalid Idempotency-Key header (16–64 letters, digits, '-' or '_').");
        }
        String fingerprint = fingerprint(me.profileId(), req);
        Result existing = tx.execute(s -> findExisting(me, idempotencyKey, fingerprint));
        if (existing != null) return existing;

        rateLimiter.consume("order-place", me.profileId().toString(), 10, Duration.ofMinutes(10));
        try {
            return tx.execute(s -> create(me, idempotencyKey, fingerprint, req));
        } catch (DataIntegrityViolationException e) {
            // A concurrent request with the same key won the race: return its order.
            Result winner = tx.execute(s -> findExisting(me, idempotencyKey, fingerprint));
            if (winner != null) return winner;
            throw e;
        }
    }

    private Result findExisting(AuthPrincipal me, String key, String fingerprint) {
        return orders.findByIdempotencyKey(key).map(o -> {
            boolean sameCustomer = o.getCustomer() != null && o.getCustomer().getId().equals(me.profileId());
            if (!sameCustomer || !fingerprint.equals(o.getCheckoutFingerprint())) {
                throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED",
                        "This checkout was already used for a different order. Please refresh and try again.");
            }
            return new Result(o.getOrderNumber(), false);
        }).orElse(null);
    }

    private Result create(AuthPrincipal me, String key, String fingerprint, PlaceOrderRequest req) {
        OrderingRules.Context ctx = rules.load();
        RestaurantSettings s = ctx.settings();
        if (!s.isAcceptingOrders()) {
            throw ApiException.conflict("ORDERING_PAUSED", "We're not taking online orders right now. Please try again later.");
        }
        if (!rules.openNow(ctx)) {
            throw ApiException.conflict("ORDERING_CLOSED", "Online ordering is closed at the moment.");
        }
        PickupMethod method = pickupMethod(req.fulfilmentType(), s);
        checkPaymentMethod(req.paymentMethod(), s);

        String name = req.customerName().trim().replaceAll("\\s+", " ");
        if (!NAME.matcher(name).matches()) {
            throw validation("customerName", "Please enter your name using letters only.");
        }
        Customer customer = customers.findById(me.profileId())
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "This area is for customers."));
        String phone = customer.getUser().getPhoneE164();
        if (phone == null) {
            throw new ApiException(HttpStatus.FORBIDDEN, "PHONE_REQUIRED", "Please log in again with your mobile number.");
        }

        VehicleType vehicleType = null;
        String vehicleNumber = null;
        String vehicleDescription = blankToNull(req.vehicleDescription());
        if (method == PickupMethod.DRIVE_IN) {
            if (req.vehicleType() == null) throw validation("vehicleType", "Please choose your vehicle type.");
            vehicleType = req.vehicleType();
            vehicleNumber = normaliseVehicleNumber(req.vehicleNumber());
            if (vehicleNumber == null) throw validation("vehicleNumber", "Please enter your vehicle number, e.g. TS 02 AB 1234.");
        }

        OrderPricing.Priced priced = pricing.price(req.lines(), s, ctx.zone(), ctx.now(), req.couponCode(), me.profileId(), true, req.fulfilmentType());
        OrderPricing.PricedLine bad = priced.lines().stream().filter(l -> !l.orderable()).findFirst().orElse(null);
        if (bad != null) {
            throw ApiException.conflict("CART_INVALID", bad.issueMessage());
        }
        if (priced.couponError() != null) throw priced.couponError();
        OrderPricing.Totals t = priced.totals();
        if (s.getMinOrderAmount() != null && t.subtotal().compareTo(s.getMinOrderAmount()) < 0) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "MIN_ORDER_NOT_MET",
                    "The minimum order is ₹" + OrderViews.money(s.getMinOrderAmount()) + ".");
        }

        List<MenuItem> menuItems = priced.lines().stream().map(OrderPricing.PricedLine::item).toList();
        Integer prep = rules.prepMinutes(ctx, menuItems);
        OrderingRules.Slot slot = null;
        if (req.scheduledFor() != null) {
            if (!ctx.schedulingConfigured()) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "SCHEDULING_UNAVAILABLE",
                        "Scheduled pickup is not available yet. Please choose 'As soon as possible'.");
            }
            slot = rules.slots(ctx, prep).stream().filter(x -> x.start().equals(req.scheduledFor())).findFirst()
                    .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PICKUP_TIME",
                            "That pickup time is no longer available. Please choose another slot."));
        }

        if (req.expectedTotal().setScale(2, java.math.RoundingMode.UNNECESSARY).compareTo(t.total()) != 0) {
            throw ApiException.conflict("PRICE_CHANGED",
                    "Prices or charges have changed. Please review the new total of ₹" + OrderViews.money(t.total()) + ".");
        }

        boolean online = req.paymentMethod() == OrderPaymentMethod.ONLINE;
        if (online && t.total().signum() <= 0) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PAYMENT_METHOD_UNAVAILABLE",
                    "There is nothing to pay online for this order. Please choose Pay at pickup.");
        }
        Instant now = ctx.now();
        Order order = new Order();
        order.setCustomer(customer);
        order.setCustomerName(name);
        order.setCustomerPhoneE164(phone);
        order.setFulfilmentType(req.fulfilmentType());
        order.setPaymentMethod(req.paymentMethod());
        order.setCurrency(s.getCurrency());
        order.setSubtotalAmount(t.subtotal());
        order.setDiscountAmount(t.discount());
        order.setTaxAmount(t.tax());
        order.setTaxRatePercent(t.taxRate());
        order.setPackagingAmount(t.packaging());
        order.setTotalAmount(t.total());
        if (priced.coupon() != null) {
            order.setCoupon(priced.coupon());
            order.setCouponCode(priced.coupon().getCode().toUpperCase(Locale.ROOT));
        }
        order.setKitchenNote(blankToNull(req.kitchenNote()));
        order.setScheduledFor(slot == null ? null : slot.start());
        order.setEstimatedReadyAt(slot != null ? slot.start() : prep == null ? null : now.plus(Duration.ofMinutes(prep)));
        order.setIdempotencyKey(key);
        order.setCheckoutFingerprint(fingerprint);

        for (OrderPricing.PricedLine l : priced.lines()) {
            OrderItem item = OrderItem.snapshotOf(l.item(), l.unitPrice(), l.request().quantity());
            item.setNote(blankToNull(l.request().note()));
            if (l.portion() != null) item.addCustomization(OrderItemCustomization.snapshotOf(l.portion()));
            for (MenuCustomization a : l.addOns()) item.addCustomization(OrderItemCustomization.snapshotOf(a));
            order.addItem(item);
        }

        PickupDetails pickup = new PickupDetails(method);
        pickup.setVehicleType(vehicleType);
        pickup.setVehicleNumber(vehicleNumber);
        pickup.setVehicleDescription(method == PickupMethod.DRIVE_IN ? vehicleDescription : null);
        if (slot != null) {
            pickup.setPickupSlotStart(slot.start());
            pickup.setPickupSlotEnd(slot.end());
        }
        order.attachPickupDetails(pickup);

        if (online) {
            order.transitionTo(OrderStatus.PENDING_PAYMENT, ActorType.CUSTOMER, customer.getUser(), null);
        } else {
            order.setPlacedAt(now);
            order.transitionTo(OrderStatus.PLACED, ActorType.CUSTOMER, customer.getUser(), null);
        }
        orders.saveAndFlush(order);

        if (priced.coupon() != null) {
            CouponRedemption redemption = new CouponRedemption(priced.coupon(), order, customer, t.discount());
            redemption.setCustomerPhone(phone);
            redemption.setOrderSubtotal(t.subtotal());
            redemptions.save(redemption);
        }
        if (online) {
            // One Razorpay order per food order, for the server-calculated total. Retries reuse it, so the
            // customer can never be charged twice. If Razorpay cannot be reached the whole order rolls back.
            Payment attempt = Payment.forOrder(order, PaymentMethod.RAZORPAY, t.total(), "order:" + order.getId());
            try {
                attempt.setRazorpayOrderId(gateway.createProviderOrder(attempt));
            } catch (GatewayException e) {
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PAYMENT_PROVIDER_UNAVAILABLE",
                        "Online payment could not be started. Please try again or choose Pay at pickup.");
            }
            payments.save(attempt);
        }

        // Remember name and vehicle for next time, without overwriting what the customer already set.
        if (customer.getFullName() == null || customer.getFullName().isBlank()) customer.setFullName(name);
        if (method == PickupMethod.DRIVE_IN && customer.getVehicleNumber() == null) {
            customer.setVehicleNumber(vehicleNumber);
            customer.setVehicleDescription(vehicleDescription);
        }

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("orderNumber", order.getOrderNumber());
        details.put("total", t.total().toPlainString());
        details.put("fulfilment", req.fulfilmentType().name());
        details.put("paymentMethod", req.paymentMethod().name());
        details.put("lines", priced.lines().size());
        AuditService.AuditEvent event = AuditService.AuditEvent.of(AuditActions.ORDER_PLACED, ActorType.CUSTOMER, me.userId(),
                "order", order.getId(), details);
        AfterCommit.run(() -> audit.record(event));
        AfterCommit.run(() -> carts.clear(me.profileId()));
        events.changed(order, "CREATED");
        return new Result(order.getOrderNumber(), true);
    }

    private static PickupMethod pickupMethod(FulfilmentType type, RestaurantSettings s) {
        return switch (type) {
            case DELIVERY -> throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DELIVERY_UNAVAILABLE",
                    "Home delivery is coming soon. Please choose self pickup or drive-in.");
            case SELF_PICKUP -> {
                if (!s.isSelfPickupEnabled()) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "FULFILMENT_UNAVAILABLE",
                        "Self pickup is not available right now.");
                yield PickupMethod.SELF_PICKUP;
            }
            case DRIVE_IN -> {
                if (!s.isDriveInEnabled()) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "FULFILMENT_UNAVAILABLE",
                        "Drive-in pickup is not available right now.");
                yield PickupMethod.DRIVE_IN;
            }
        };
    }

    private void checkPaymentMethod(OrderPaymentMethod m, RestaurantSettings s) {
        boolean ok = switch (m) {
            case PAY_AT_PICKUP -> s.isPayAtPickupEnabled();
            case ONLINE -> s.isOnlinePaymentEnabled() && gateway.isAvailable();
            case COD -> false;
        };
        if (!ok) {
            String message = m == OrderPaymentMethod.ONLINE
                    ? "Online payment is not available right now. Please choose Pay at pickup."
                    : m == OrderPaymentMethod.COD ? "Cash on delivery is not available." : "Pay at pickup is not available right now.";
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PAYMENT_METHOD_UNAVAILABLE", message);
        }
    }

    /** Upper-case, single spaces, letters/digits/spaces/hyphens, 4–20 characters (e.g. "TS 02 AB 1234"). */
    static String normaliseVehicleNumber(String raw) {
        if (raw == null) return null;
        String v = raw.trim().toUpperCase(Locale.ROOT).replaceAll("\\s+", " ");
        return VEHICLE_NUMBER.matcher(v).matches() ? v : null;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static ApiException validation(String field, String message) {
        return new FieldValidationException(field, message);
    }

    private String fingerprint(UUID customerId, PlaceOrderRequest req) {
        try {
            String canonical = customerId + "|" + mapper.writeValueAsString(req);
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

}
