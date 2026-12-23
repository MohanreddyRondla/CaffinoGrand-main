package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.common.config.OrderingProperties;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.menu.domain.MenuCustomization;
import in.caffinogrand.api.marketing.domain.Coupon;
import in.caffinogrand.api.marketing.service.CouponService;
import in.caffinogrand.api.orders.domain.FulfilmentType;
import in.caffinogrand.api.orders.web.OrderDtos.AppliedCoupon;
import in.caffinogrand.api.orders.web.OrderDtos.CouponOffer;
import in.caffinogrand.api.orders.web.OrderDtos.CartLine;
import in.caffinogrand.api.orders.web.OrderDtos.Charges;
import in.caffinogrand.api.orders.web.OrderDtos.Issue;
import in.caffinogrand.api.orders.web.OrderDtos.QuoteLine;
import in.caffinogrand.api.orders.web.OrderDtos.QuoteResponse;
import in.caffinogrand.api.orders.web.OrderDtos.SavedCart;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static in.caffinogrand.api.orders.service.OrderViews.money;

/**
 * Cart pricing ("quote") and the logged-in customer's saved cart.
 *
 * <p>The quote prices lines against the live menu and settings and reports every problem the
 * customer must fix (removed or unavailable dishes, invalid options, minimum order, coupon). The
 * saved cart holds only menu ids, quantities and notes (no prices, no personal data) in Redis.
 */
@Service
public class CartService {

    private final OrderingRules rules;
    private final OrderPricing pricing;
    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;
    private final OrderingProperties props;
    private final CouponService couponService;

    public CartService(OrderingRules rules, OrderPricing pricing, StringRedisTemplate redis, ObjectMapper mapper,
                       OrderingProperties props, CouponService couponService) {
        this.couponService = couponService;
        this.rules = rules;
        this.pricing = pricing;
        this.redis = redis;
        this.mapper = mapper;
        this.props = props;
    }

    @Transactional(readOnly = true)
    public QuoteResponse quote(List<CartLine> lines, String couponCode, FulfilmentType fulfilment, AuthPrincipal customer) {
        OrderingRules.Context ctx = rules.load();
        OrderPricing.Priced priced = pricing.price(lines, ctx.settings(), ctx.zone(), ctx.now(), couponCode,
                customer == null ? null : customer.profileId(), false, fulfilment);
        return toQuote(priced, ctx);
    }

    /**
     * Coupons the restaurant lists under "Available offers", with whether this cart can use each one now.
     * Only what a customer may see: no notes, limits or usage counts.
     */
    @Transactional(readOnly = true)
    public List<CouponOffer> offers(List<CartLine> lines, FulfilmentType fulfilment, AuthPrincipal customer) {
        OrderingRules.Context ctx = rules.load();
        OrderPricing.Priced priced = pricing.price(lines, ctx.settings(), ctx.zone(), ctx.now(), null, null, false, fulfilment);
        BigDecimal subtotal = priced.totals().subtotal();
        return couponService.offers(customer == null ? null : customer.profileId(),
                        OrderPricing.basket(priced.lines(), subtotal, fulfilment), ctx.now()).stream()
                .map(o -> {
                    Coupon c = o.coupon();
                    return new CouponOffer(c.getCode().toUpperCase(java.util.Locale.ROOT), c.getName(), c.getDescription(),
                            CouponService.headline(c), money(c.getMinOrderAmount()), money(subtotal), c.getValidUntil(),
                            c.getFulfilmentScope().name(), !c.getTargets().isEmpty() || c.isExcludeDiscountedItems(),
                            o.eligible(), money(o.discount()), o.reasonCode(), o.reason());
                }).toList();
    }

    QuoteResponse toQuote(OrderPricing.Priced priced, OrderingRules.Context ctx) {
        List<QuoteLine> out = new ArrayList<>();
        List<Issue> issues = new ArrayList<>();
        for (OrderPricing.PricedLine l : priced.lines()) {
            var item = l.item();
            CartLine r = l.request();
            out.add(new QuoteLine(l.index(), r.menuItemId(), item == null ? null : item.getSlug(),
                    item == null ? null : item.getName(), item == null ? null : item.getDietType().name(),
                    item == null ? null : item.getImageUrl(),
                    l.portion() == null ? r.portionId() : l.portion().getId(),
                    l.portion() == null ? null : l.portion().getName(),
                    r.addOns(), l.addOns().stream().map(MenuCustomization::getName).toList(),
                    r.quantity(), money(l.unitPrice()), money(l.lineTotal()), r.note(), l.issue(), l.issueMessage()));
            if (!l.orderable()) issues.add(new Issue(l.issue(), l.issueMessage(), l.index()));
        }
        OrderPricing.Totals t = priced.totals();
        BigDecimal min = ctx.settings().getMinOrderAmount();
        if (min != null && t.itemCount() > 0 && t.subtotal().compareTo(min) < 0) {
            issues.add(new Issue("MIN_ORDER_NOT_MET", "The minimum order is ₹" + money(min) + ".", null));
        }
        AppliedCoupon coupon = priced.coupon() == null ? null
                : new AppliedCoupon(priced.coupon().getCode().toUpperCase(java.util.Locale.ROOT), priced.coupon().getDescription(), money(t.discount()),
                priced.coupon().getName(), CouponService.headline(priced.coupon()));
        boolean ready = t.itemCount() > 0 && issues.isEmpty() && priced.couponError() == null;
        return new QuoteResponse(out, t.itemCount(), charges(t, ctx.settings().getCurrency()), coupon,
                priced.couponError() == null ? null : priced.couponError().getMessage(),
                priced.couponError() == null ? null : priced.couponError().getCode(), issues, ready);
    }

    static Charges charges(OrderPricing.Totals t, String currency) {
        return new Charges(money(t.subtotal()), money(t.discount()), t.taxRate() == null ? null : t.taxRate().toPlainString(),
                t.taxIncluded(), money(t.tax()), money(t.taxIncludedAmount()), t.packagingConfigured(), money(t.packaging()),
                money(t.total()), currency);
    }

    // ------------------------------------------------------------------ saved cart (Redis)

    private static String key(UUID customerId) {
        return "caffino:cart:" + customerId;
    }

    public SavedCart saved(AuthPrincipal me) {
        String json = redis.opsForValue().get(key(me.profileId()));
        if (json == null) return new SavedCart(List.of());
        try {
            return mapper.readValue(json, SavedCart.class);
        } catch (RuntimeException e) {
            redis.delete(key(me.profileId())); // unreadable (older format): start again
            return new SavedCart(List.of());
        }
    }

    public SavedCart save(AuthPrincipal me, SavedCart cart) {
        if (cart.lines().isEmpty()) {
            redis.delete(key(me.profileId()));
            return cart;
        }
        String json = mapper.writeValueAsString(cart);
        if (json.length() > 32_000) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "CART_TOO_LARGE", "Your cart is too large.");
        }
        redis.opsForValue().set(key(me.profileId()), json, props.cartTtl());
        return cart;
    }

    public void clear(UUID customerId) {
        redis.delete(key(customerId));
    }
}
