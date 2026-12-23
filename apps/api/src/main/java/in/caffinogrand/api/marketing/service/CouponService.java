package in.caffinogrand.api.marketing.service;

import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.marketing.domain.Coupon;
import in.caffinogrand.api.marketing.domain.CouponTarget;
import in.caffinogrand.api.marketing.domain.DiscountType;
import in.caffinogrand.api.marketing.domain.FulfilmentScope;
import in.caffinogrand.api.marketing.domain.RedemptionStatus;
import in.caffinogrand.api.marketing.repository.CouponRedemptionRepository;
import in.caffinogrand.api.marketing.repository.CouponRepository;
import in.caffinogrand.api.orders.domain.FulfilmentType;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Coupon validation and discount calculation: the only place a coupon is ever turned into money. The
 * cart quote and the checkout both go through {@link #apply}, so they cannot disagree.
 *
 * <p>The discount is worked out on the <em>eligible</em> lines only (the coupon's categories and dishes,
 * minus its exclusions) and never exceeds their total. Dish prices themselves are not changed.
 *
 * <p>At checkout the coupon row is locked ({@code forUpdate}) while usage limits are counted, so two
 * concurrent checkouts cannot both take the last use.
 */
@Service
public class CouponService {

    private final CouponRepository coupons;
    private final CouponRedemptionRepository redemptions;

    public CouponService(CouponRepository coupons, CouponRedemptionRepository redemptions) {
        this.coupons = coupons;
        this.redemptions = redemptions;
    }

    /** One orderable cart line, as priced by the order pricing. */
    public record Line(UUID menuItemId, UUID categoryId, BigDecimal lineTotal, int quantity, boolean alreadyDiscounted) {
    }

    /**
     * @param fulfilment the chosen pickup method, or null when the customer has not chosen yet (the cart page):
     *                   the pickup rule is then checked later, at checkout
     */
    public record Basket(List<Line> lines, BigDecimal subtotal, FulfilmentType fulfilment) {
    }

    /** @param eligibleAmount the part of the subtotal the discount was worked out on */
    public record Applied(Coupon coupon, BigDecimal discount, BigDecimal eligibleAmount) {
    }

    /** A listed coupon and whether this basket can use it now. */
    public record Offer(Coupon coupon, boolean eligible, BigDecimal discount, String reasonCode, String reason) {
    }

    /** A coupon that cannot be applied; {@code code} is shown to the UI as couponErrorCode. */
    public static class CouponRejected extends ApiException {
        public CouponRejected(String code, String message) {
            super(HttpStatus.UNPROCESSABLE_ENTITY, code, message);
        }
    }

    /**
     * @param customerId the logged-in customer, or null for a guest (coupons then need login)
     * @param forUpdate  lock the coupon row (checkout) rather than a plain read (quote)
     */
    public Applied apply(String rawCode, UUID customerId, Basket basket, Instant now, boolean forUpdate) {
        String code = rawCode.trim();
        if (customerId == null) {
            throw new CouponRejected("COUPON_LOGIN_REQUIRED", "Please log in to use a coupon.");
        }
        if (!code.matches("^[A-Za-z0-9_-]{3,30}$")) {
            throw new CouponRejected("COUPON_INVALID", "This coupon code is not valid.");
        }
        Optional<Coupon> found = forUpdate ? coupons.findByCodeForUpdate(code) : coupons.findByCode(code);
        Coupon c = found.orElseThrow(() -> new CouponRejected("COUPON_INVALID", "This coupon code is not valid."));
        return evaluate(c, customerId, basket, now);
    }

    /**
     * Listed coupons with whether this basket qualifies. Coupons that are switched off, outside their dates,
     * fully used, or already used up by this customer are left out rather than shown as unavailable.
     *
     * @param customerId null for a guest: the per-customer limit is then checked when they log in to order
     */
    public List<Offer> offers(UUID customerId, Basket basket, Instant now) {
        List<Offer> out = new ArrayList<>();
        for (Coupon c : coupons.findByListedTrueAndActiveTrueOrderByCreatedAtDesc()) {
            try {
                Applied a = evaluate(c, customerId, basket, now);
                out.add(new Offer(c, true, a.discount(), null, null));
            } catch (CouponRejected e) {
                switch (e.getCode()) {
                    case "COUPON_MIN_ORDER", "COUPON_MAX_ORDER", "COUPON_MIN_QUANTITY", "COUPON_NOT_APPLICABLE", "COUPON_PICKUP_METHOD" ->
                            out.add(new Offer(c, false, null, e.getCode(), e.getMessage()));
                    default -> { /* not offered */ }
                }
            }
        }
        return out;
    }

    private Applied evaluate(Coupon c, UUID customerId, Basket basket, Instant now) {
        if (!c.isActive()) {
            throw new CouponRejected("COUPON_DISABLED", "This coupon is not available right now.");
        }
        if (c.getValidFrom() != null && now.isBefore(c.getValidFrom())) {
            throw new CouponRejected("COUPON_NOT_STARTED", "This coupon is not active yet.");
        }
        if (c.getValidUntil() != null && !now.isBefore(c.getValidUntil())) {
            throw new CouponRejected("COUPON_EXPIRED", "This coupon has expired.");
        }
        if (c.getUsageLimitTotal() != null
                && redemptions.countByCouponIdAndStatus(c.getId(), RedemptionStatus.APPLIED) >= c.getUsageLimitTotal()) {
            throw new CouponRejected("COUPON_LIMIT_REACHED", "This coupon has been fully used.");
        }
        if (customerId != null && c.getUsageLimitPerCustomer() != null
                && redemptions.countByCouponIdAndCustomerIdAndStatus(c.getId(), customerId, RedemptionStatus.APPLIED) >= c.getUsageLimitPerCustomer()) {
            throw new CouponRejected("COUPON_ALREADY_USED", "You have already used this coupon.");
        }
        FulfilmentScope scope = c.getFulfilmentScope();
        if (basket.fulfilment() != null && scope != null && scope != FulfilmentScope.BOTH
                && !scope.name().equals(basket.fulfilment().name())) {
            throw new CouponRejected("COUPON_PICKUP_METHOD", scope == FulfilmentScope.DRIVE_IN
                    ? "This coupon is for drive-in pickup orders only."
                    : "This coupon is for self pickup orders only.");
        }
        BigDecimal subtotal = basket.subtotal();
        if (c.getMinOrderAmount() != null && subtotal.compareTo(c.getMinOrderAmount()) < 0) {
            throw new CouponRejected("COUPON_MIN_ORDER",
                    "Add items worth ₹" + rupees(c.getMinOrderAmount()) + " or more to use this coupon.");
        }
        if (c.getMaxOrderAmount() != null && subtotal.compareTo(c.getMaxOrderAmount()) > 0) {
            throw new CouponRejected("COUPON_MAX_ORDER",
                    "This coupon is for orders up to ₹" + rupees(c.getMaxOrderAmount()) + ".");
        }
        List<Line> eligible = eligibleLines(c, basket.lines());
        BigDecimal eligibleAmount = Money.round(eligible.stream().map(Line::lineTotal).reduce(BigDecimal.ZERO, BigDecimal::add));
        if (eligibleAmount.signum() <= 0) {
            throw new CouponRejected("COUPON_NOT_APPLICABLE", "This coupon does not apply to the dishes in your cart.");
        }
        if (c.getMinItemQuantity() != null) {
            int quantity = eligible.stream().mapToInt(Line::quantity).sum();
            if (quantity < c.getMinItemQuantity()) {
                throw new CouponRejected("COUPON_MIN_QUANTITY",
                        "Add " + (c.getMinItemQuantity() - quantity) + " more eligible "
                                + (c.getMinItemQuantity() - quantity == 1 ? "item" : "items") + " to use this coupon.");
            }
        }
        return new Applied(c, discount(c, eligibleAmount), eligibleAmount);
    }

    /** Lines the coupon may discount: inside its categories or dishes (if it names any) and not excluded. */
    static List<Line> eligibleLines(Coupon c, List<Line> lines) {
        Set<UUID> inCategories = new HashSet<>(), inItems = new HashSet<>(), exCategories = new HashSet<>(), exItems = new HashSet<>();
        for (CouponTarget t : c.getTargets()) {
            boolean include = t.getMode() == CouponTarget.Mode.INCLUDE;
            if (t.getCategoryId() != null) (include ? inCategories : exCategories).add(t.getCategoryId());
            if (t.getMenuItemId() != null) (include ? inItems : exItems).add(t.getMenuItemId());
        }
        boolean wholeMenu = inCategories.isEmpty() && inItems.isEmpty();
        return lines.stream()
                .filter(l -> wholeMenu || inItems.contains(l.menuItemId()) || inCategories.contains(l.categoryId()))
                .filter(l -> !exItems.contains(l.menuItemId()) && !exCategories.contains(l.categoryId()))
                .filter(l -> !(c.isExcludeDiscountedItems() && l.alreadyDiscounted()))
                .toList();
    }

    /** Discount on an amount: flat amount or percentage (capped), never more than the amount itself. */
    static BigDecimal discount(Coupon c, BigDecimal amount) {
        BigDecimal d = c.getDiscountType() == DiscountType.FLAT
                ? c.getDiscountValue()
                : amount.multiply(c.getDiscountValue()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        if (c.getMaxDiscountAmount() != null && d.compareTo(c.getMaxDiscountAmount()) > 0) d = c.getMaxDiscountAmount();
        if (d.compareTo(amount) > 0) d = amount;
        return Money.round(d);
    }

    /** "10% off" or "₹100 off", with the cap when there is one: what the customer is shown. */
    public static String headline(Coupon c) {
        if (c.getDiscountType() == DiscountType.FLAT) return "₹" + rupees(c.getDiscountValue()) + " off";
        String h = c.getDiscountValue().stripTrailingZeros().toPlainString() + "% off";
        return c.getMaxDiscountAmount() == null ? h : h + ", up to ₹" + rupees(c.getMaxDiscountAmount());
    }

    /** Whole rupees without ".00"; paise only when there are any. */
    static String rupees(BigDecimal amount) {
        BigDecimal r = Money.round(amount);
        return r.stripTrailingZeros().scale() <= 0 ? r.setScale(0, RoundingMode.UNNECESSARY).toPlainString() : r.toPlainString();
    }
}
