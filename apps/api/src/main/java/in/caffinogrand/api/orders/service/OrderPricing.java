package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.marketing.domain.Coupon;
import in.caffinogrand.api.marketing.service.CouponService;
import in.caffinogrand.api.orders.domain.FulfilmentType;
import in.caffinogrand.api.menu.domain.CustomizationKind;
import in.caffinogrand.api.menu.domain.MenuCustomization;
import in.caffinogrand.api.menu.domain.MenuItem;
import in.caffinogrand.api.menu.domain.MenuItemAvailability;
import in.caffinogrand.api.menu.repository.MenuItemRepository;
import in.caffinogrand.api.orders.web.OrderDtos.CartLine;
import in.caffinogrand.api.settings.domain.PackagingChargeType;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Server-side pricing. Every amount is computed here from the live menu and settings with
 * BigDecimal; nothing price-related is ever read from the client.
 *
 * <ul>
 *   <li>Unit price = chosen portion price (or the base price when the dish has no portions) + add-ons.</li>
 *   <li>Line total = unit price × quantity. Subtotal = Σ line totals.</li>
 *   <li>Discount = coupon discount on the subtotal (capped at the subtotal).</li>
 *   <li>Tax only when a GST rate is configured: exclusive prices add (subtotal − discount) × rate,
 *       rounded half-up to paise; inclusive prices add nothing and report the GST they contain.</li>
 *   <li>Packaging only when configured: flat per order, or per item × total quantity.</li>
 *   <li>Total = subtotal + tax + packaging − discount (the database checks the same identity).</li>
 * </ul>
 */
@Component
public class OrderPricing {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final MenuItemRepository menuItems;
    private final CouponService couponService;

    public OrderPricing(MenuItemRepository menuItems, CouponService couponService) {
        this.menuItems = menuItems;
        this.couponService = couponService;
    }

    /** A cart line after validation. {@code issue} is null when it can be ordered. */
    public record PricedLine(int index, CartLine request, MenuItem item, MenuCustomization portion,
                             List<MenuCustomization> addOns, BigDecimal unitPrice, BigDecimal lineTotal,
                             String issue, String issueMessage) {

        public boolean orderable() {
            return issue == null;
        }
    }

    public record Totals(BigDecimal subtotal, BigDecimal discount, BigDecimal taxRate, boolean taxIncluded,
                         BigDecimal tax, BigDecimal taxIncludedAmount, boolean packagingConfigured,
                         BigDecimal packaging, BigDecimal total, int itemCount) {
    }

    public record Priced(List<PricedLine> lines, Totals totals, Coupon coupon, CouponService.CouponRejected couponError) {

        public boolean allOrderable() {
            return lines.stream().allMatch(PricedLine::orderable);
        }
    }

    /**
     * Prices the lines. Lines that cannot be ordered are reported, not thrown, and are left out of
     * the totals, so the cart can show exactly what needs to change.
     *
     * @param customerId    for coupon eligibility (null for guests)
     * @param lockCoupon    lock the coupon row (checkout)
     * @param fulfilment    the chosen pickup method, or null when not chosen yet (the cart page)
     */
    public Priced price(List<CartLine> requested, RestaurantSettings settings, ZoneId zone, Instant now,
                        String couponCode, UUID customerId, boolean lockCoupon, FulfilmentType fulfilment) {
        List<UUID> ids = requested.stream().map(CartLine::menuItemId).distinct().toList();
        Map<UUID, MenuItem> items = ids.isEmpty() ? Map.of()
                : menuItems.findForPricing(ids).stream().collect(Collectors.toMap(MenuItem::getId, Function.identity()));

        List<PricedLine> lines = new ArrayList<>();
        for (int i = 0; i < requested.size(); i++) {
            lines.add(priceLine(i, requested.get(i), items.get(requested.get(i).menuItemId()), zone, now));
        }

        BigDecimal subtotal = Money.round(lines.stream().filter(PricedLine::orderable)
                .map(PricedLine::lineTotal).reduce(BigDecimal.ZERO, BigDecimal::add));
        int itemCount = lines.stream().filter(PricedLine::orderable).mapToInt(l -> l.request().quantity()).sum();

        Coupon coupon = null;
        CouponService.CouponRejected couponError = null;
        BigDecimal discount = Money.round(BigDecimal.ZERO);
        if (couponCode != null && !couponCode.isBlank() && subtotal.signum() > 0) {
            try {
                CouponService.Applied applied = couponService.apply(couponCode, customerId, basket(lines, subtotal, fulfilment), now, lockCoupon);
                if (applied.discount().signum() > 0) {
                    coupon = applied.coupon();
                    discount = applied.discount();
                } else {
                    couponError = new CouponService.CouponRejected("COUPON_NOT_APPLICABLE", "This coupon gives no discount on this order.");
                }
            } catch (CouponService.CouponRejected e) {
                couponError = e;
            }
        }

        BigDecimal taxable = subtotal.subtract(discount);
        BigDecimal rate = settings.getTaxRatePercent();
        boolean inclusive = Boolean.TRUE.equals(settings.getPricesIncludeTax());
        BigDecimal tax = Money.round(BigDecimal.ZERO);
        BigDecimal included = null;
        if (rate != null) {
            if (inclusive) {
                // GST contained in an inclusive price P at rate r: P − P / (1 + r/100).
                BigDecimal divisor = BigDecimal.ONE.add(rate.divide(HUNDRED, 6, RoundingMode.HALF_UP));
                included = Money.round(taxable.subtract(taxable.divide(divisor, 6, RoundingMode.HALF_UP)));
            } else {
                tax = Money.round(taxable.multiply(rate).divide(HUNDRED, 6, RoundingMode.HALF_UP));
            }
        }

        PackagingChargeType packagingType = settings.getPackagingChargeType();
        BigDecimal packagingValue = settings.getPackagingChargeValue();
        boolean packagingConfigured = packagingType != null && packagingType != PackagingChargeType.NONE && packagingValue != null;
        BigDecimal packaging = Money.round(BigDecimal.ZERO);
        if (packagingConfigured && itemCount > 0) {
            packaging = Money.round(packagingType == PackagingChargeType.PER_ITEM
                    ? packagingValue.multiply(BigDecimal.valueOf(itemCount))
                    : packagingValue);
        }

        BigDecimal total = Money.round(subtotal.add(tax).add(packaging).subtract(discount));
        Totals totals = new Totals(subtotal, discount, rate, inclusive && rate != null, tax, included,
                packagingConfigured, packaging, total, itemCount);
        return new Priced(lines, totals, coupon, couponError);
    }

    /** The orderable lines as the coupon rules see them. A dish counts as already discounted when it shows a higher "was" price. */
    public static CouponService.Basket basket(List<PricedLine> lines, BigDecimal subtotal, FulfilmentType fulfilment) {
        List<CouponService.Line> out = lines.stream().filter(PricedLine::orderable)
                .map(l -> new CouponService.Line(l.item().getId(), l.item().getCategory().getId(), l.lineTotal(), l.request().quantity(),
                        l.item().getOriginalPrice() != null && l.item().getOriginalPrice().compareTo(l.item().getBasePrice()) > 0))
                .toList();
        return new CouponService.Basket(out, subtotal, fulfilment);
    }

    private PricedLine priceLine(int index, CartLine req, MenuItem item, ZoneId zone, Instant now) {
        if (item == null || item.getArchivedAt() != null || !item.getCategory().isActive()) {
            return issue(index, req, null, "ITEM_NOT_FOUND", "This dish is no longer on the menu. Please remove it.");
        }
        if (!item.isAvailable() || !inAvailabilityWindow(item, zone, now)) {
            return issue(index, req, item, "ITEM_UNAVAILABLE", item.getName() + " is not available right now. Please remove it to continue.");
        }
        List<MenuCustomization> live = item.getCustomizations().stream().filter(c -> c.getArchivedAt() == null).toList();
        List<MenuCustomization> portions = live.stream().filter(c -> c.getKind() == CustomizationKind.PORTION).toList();

        MenuCustomization portion = null;
        if (req.portionId() != null) {
            Optional<MenuCustomization> p = portions.stream().filter(c -> c.getId().equals(req.portionId())).findFirst();
            if (p.isEmpty()) return issue(index, req, item, "OPTION_INVALID", "The chosen portion for " + item.getName() + " is no longer offered.");
            portion = p.get();
        } else if (!portions.isEmpty()) {
            return issue(index, req, item, "PORTION_REQUIRED", "Please choose a portion for " + item.getName() + ".");
        }
        if (portion != null && !portion.isAvailable()) {
            return issue(index, req, item, "OPTION_UNAVAILABLE", portion.getName() + " portion of " + item.getName() + " is not available right now.");
        }

        if (new HashSet<>(req.addOns()).size() != req.addOns().size()) {
            return issue(index, req, item, "OPTION_INVALID", "An add-on was selected twice.");
        }
        List<MenuCustomization> addOns = new ArrayList<>();
        for (UUID addOnId : new LinkedHashSet<>(req.addOns())) {
            Optional<MenuCustomization> a = live.stream()
                    .filter(c -> c.getKind() == CustomizationKind.ADD_ON && c.getId().equals(addOnId)).findFirst();
            if (a.isEmpty()) return issue(index, req, item, "OPTION_INVALID", "An add-on for " + item.getName() + " is no longer offered.");
            if (!a.get().isAvailable()) {
                return issue(index, req, item, "OPTION_UNAVAILABLE", a.get().getName() + " is not available right now.");
            }
            addOns.add(a.get());
        }

        BigDecimal unit = portion != null ? portion.getPriceAmount() : item.getBasePrice();
        // A price of 0 means the menu prints no amount ("MRP": bottled water, soft drinks). It is never sold for nothing.
        if (unit.signum() == 0) {
            return issue(index, req, item, "PRICE_ON_REQUEST", item.getName() + " is sold at MRP and cannot be ordered online. Please ask for it at the counter.");
        }
        for (MenuCustomization a : addOns) unit = unit.add(a.getPriceAmount());
        unit = Money.round(unit);
        BigDecimal lineTotal = Money.round(unit.multiply(BigDecimal.valueOf(req.quantity())));
        return new PricedLine(index, req, item, portion, addOns, unit, lineTotal, null, null);
    }

    private static PricedLine issue(int index, CartLine req, MenuItem item, String code, String message) {
        return new PricedLine(index, req, item, null, List.of(), null, null, code, message);
    }

    /** Items without availability windows can be ordered whenever ordering is open. */
    static boolean inAvailabilityWindow(MenuItem item, ZoneId zone, Instant now) {
        List<MenuItemAvailability> windows = item.getAvailabilityWindows();
        if (windows.isEmpty()) return true;
        ZonedDateTime local = now.atZone(zone);
        LocalDate date = local.toLocalDate();
        LocalTime time = local.toLocalTime();
        int dow = local.getDayOfWeek().getValue();
        return windows.stream().anyMatch(w ->
                (w.getDayOfWeek() == null || w.getDayOfWeek() == dow)
                        && (w.getValidFrom() == null || !date.isBefore(w.getValidFrom()))
                        && (w.getValidUntil() == null || !date.isAfter(w.getValidUntil()))
                        && !time.isBefore(w.getStartTime()) && time.isBefore(w.getEndTime()));
    }
}
