package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.menu.domain.MenuItem;
import in.caffinogrand.api.menu.repository.MenuItemRepository;
import in.caffinogrand.api.orders.web.OrderDtos.MethodOption;
import in.caffinogrand.api.orders.web.OrderDtos.OrderingOptions;
import in.caffinogrand.api.orders.web.OrderDtos.PickupSlot;
import in.caffinogrand.api.payments.service.PaymentGateway;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import static in.caffinogrand.api.orders.service.OrderViews.money;

/**
 * What the checkout can offer right now: whether ordering is open, which pickup and payment methods
 * are available (delivery and online payment are shown as "coming soon"), the ASAP estimate and the
 * pickup slots. Everything comes from the restaurant settings; unset values are reported as null.
 */
@Service
public class OrderingInfoService {

    private final OrderingRules rules;
    private final MenuItemRepository menuItems;
    private final PaymentGateway gateway;

    public OrderingInfoService(OrderingRules rules, MenuItemRepository menuItems, PaymentGateway gateway) {
        this.rules = rules;
        this.menuItems = menuItems;
        this.gateway = gateway;
    }

    /** @param cartItemIds dishes in the cart, so the ASAP estimate and slots use the slowest dish's prep time */
    @Transactional(readOnly = true)
    public OrderingOptions options(Collection<UUID> cartItemIds) {
        OrderingRules.Context ctx = rules.load();
        RestaurantSettings s = ctx.settings();
        List<MenuItem> items = cartItemIds == null || cartItemIds.isEmpty() ? List.of()
                : menuItems.findAllById(cartItemIds.stream().distinct().limit(50).toList());
        Integer prep = rules.prepMinutes(ctx, items);
        boolean open = rules.openNow(ctx);
        String closedReason = !s.isAcceptingOrders() ? "We're not taking online orders right now."
                : !open ? "Online ordering is closed at the moment." : null;

        List<MethodOption> pickup = List.of(
                new MethodOption("SELF_PICKUP", "Self pickup", s.isSelfPickupEnabled(), "At the counter"),
                new MethodOption("DRIVE_IN", "Drive-in pickup", s.isDriveInEnabled(), "Brought to your car"),
                new MethodOption("DELIVERY", "Delivery", false, "Coming soon"));
        boolean onlineLive = s.isOnlinePaymentEnabled() && gateway.isAvailable();
        String onlineNote = !onlineLive ? "Coming soon"
                : "TEST".equals(gateway.mode()) ? "UPI, cards, net banking · Test mode" : "UPI, cards, net banking";
        List<MethodOption> payment = List.of(
                new MethodOption("ONLINE", "Pay online", onlineLive, onlineNote),
                new MethodOption("PAY_AT_PICKUP", "Pay at pickup", s.isPayAtPickupEnabled(), "Cash or UPI at the counter"));

        List<PickupSlot> slots = rules.slots(ctx, prep).stream().map(x -> new PickupSlot(x.start(), x.end())).toList();
        return new OrderingOptions(s.isAcceptingOrders(), open, closedReason, pickup, payment, prep,
                ctx.schedulingConfigured() && !slots.isEmpty(), slots, money(s.getMinOrderAmount()),
                s.getTaxRatePercent() == null ? null : s.getTaxRatePercent().toPlainString(), s.getPricesIncludeTax(),
                s.getPackagingChargeType() == null ? null : s.getPackagingChargeType().name(),
                money(s.getPackagingChargeValue()), s.getCurrency());
    }
}
