package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderItem;
import in.caffinogrand.api.orders.domain.OrderItemCustomization;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.orders.domain.OrderStatusHistory;
import in.caffinogrand.api.orders.domain.PickupDetails;
import in.caffinogrand.api.orders.web.OrderDtos.BoardCard;
import in.caffinogrand.api.orders.web.OrderDtos.Charges;
import in.caffinogrand.api.orders.web.OrderDtos.OrderLine;
import in.caffinogrand.api.orders.web.OrderDtos.PickupInfo;
import in.caffinogrand.api.orders.web.OrderDtos.TimelineStep;
import in.caffinogrand.api.staff.repository.StaffRepository;
import in.caffinogrand.api.users.domain.User;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/** Maps orders to the DTOs shown to customers and staff. Never exposes entities. */
@Component
public class OrderViews {

    private final StaffRepository staff;

    public OrderViews(StaffRepository staff) {
        this.staff = staff;
    }

    public static String money(BigDecimal amount) {
        return amount == null ? null : Money.round(amount).toPlainString();
    }

    public List<OrderLine> lines(Order o) {
        return o.getItems().stream().map(OrderViews::line).toList();
    }

    private static OrderLine line(OrderItem i) {
        List<String> options = i.getCustomizations().stream()
                .sorted((a, b) -> a.getKind().compareTo(b.getKind()))
                .map(OrderItemCustomization::getName).toList();
        return new OrderLine(i.getItemName(), i.getDietType().name(), i.getQuantity(), money(i.getUnitPrice()),
                money(i.getLineTotal()), options, i.getNote());
    }

    public Charges charges(Order o) {
        BigDecimal rate = o.getTaxRatePercent();
        boolean inclusive = rate != null && rate.signum() > 0 && o.getTaxAmount().signum() == 0;
        String included = null;
        if (inclusive) {
            BigDecimal taxable = o.getSubtotalAmount().subtract(o.getDiscountAmount());
            BigDecimal divisor = BigDecimal.ONE.add(rate.divide(BigDecimal.valueOf(100), 6, RoundingMode.HALF_UP));
            included = money(taxable.subtract(taxable.divide(divisor, 6, RoundingMode.HALF_UP)));
        }
        return new Charges(money(o.getSubtotalAmount()), money(o.getDiscountAmount()), rate == null ? null : rate.toPlainString(),
                inclusive, money(o.getTaxAmount()), included, o.getPackagingAmount().signum() > 0, money(o.getPackagingAmount()),
                money(o.getTotalAmount()), o.getCurrency());
    }

    public PickupInfo pickup(Order o) {
        PickupDetails p = o.getPickupDetails();
        if (p == null) return null;
        return new PickupInfo(p.getMethod().name(), p.getVehicleType() == null ? null : p.getVehicleType().name(),
                p.getVehicleNumber(), p.getVehicleDescription(), p.getPickupSlotStart(), p.getPickupSlotEnd(),
                p.getCustomerArrivedAt(), p.getHandedOverAt(), staffName(p.getHandedOverBy()));
    }

    public String staffName(User user) {
        if (user == null) return null;
        return staff.findByUserId(user.getId()).map(s -> s.getDisplayName()).orElse("Staff");
    }

    /**
     * Customer tracking steps (Order Tracking design): placed → accepted → preparing → ready → picked up.
     * Times are the first time each status was reached. A rejected or cancelled order ends the
     * timeline with that state; later steps are SKIPPED.
     */
    public List<TimelineStep> timeline(Order o) {
        Map<OrderStatus, Instant> reached = new EnumMap<>(OrderStatus.class);
        for (OrderStatusHistory h : o.getStatusHistory()) reached.putIfAbsent(h.getToStatus(), h.getCreatedAt());
        reached.putIfAbsent(OrderStatus.PLACED, o.getPlacedAt());

        record Step(OrderStatus status, String key, String label) {
        }
        List<Step> steps = List.of(
                new Step(OrderStatus.PLACED, "PLACED", "Order placed"),
                new Step(OrderStatus.ACCEPTED, "ACCEPTED", "Accepted by the kitchen"),
                new Step(OrderStatus.PREPARING, "PREPARING", "Preparing your food"),
                new Step(OrderStatus.READY, "READY", "Ready for pickup"),
                new Step(OrderStatus.COMPLETED, "PICKED_UP", "Picked up"));

        boolean stopped = o.getStatus() == OrderStatus.REJECTED || o.getStatus() == OrderStatus.CANCELLED;
        int currentIndex = switch (o.getStatus()) {
            case PENDING_PAYMENT -> -1;
            case PLACED -> 0;
            case ACCEPTED -> 1;
            case PREPARING -> 2;
            case READY -> 3;
            case COMPLETED -> 4;
            case REJECTED, CANCELLED -> lastReached(steps.stream().map(Step::status).toList(), reached);
        };
        List<TimelineStep> out = new ArrayList<>();
        for (int i = 0; i < steps.size(); i++) {
            Step s = steps.get(i);
            String state;
            if (i < currentIndex || (i == currentIndex && (o.getStatus() == OrderStatus.COMPLETED || stopped))) state = "DONE";
            else if (i == currentIndex) state = "CURRENT";
            else state = stopped ? "SKIPPED" : "PENDING";
            out.add(new TimelineStep(s.key(), s.label(), state, state.equals("DONE") || state.equals("CURRENT") ? reached.get(s.status()) : null));
        }
        if (stopped) {
            out.add(new TimelineStep(o.getStatus().name(), o.getStatus() == OrderStatus.REJECTED ? "Declined by the restaurant" : "Cancelled",
                    "CURRENT", o.getCancelledAt()));
        }
        return out;
    }

    private static int lastReached(List<OrderStatus> order, Map<OrderStatus, Instant> reached) {
        int last = 0;
        for (int i = 0; i < order.size(); i++) if (reached.containsKey(order.get(i))) last = i;
        return last;
    }

    public BoardCard card(Order o) {
        List<String> preview = o.getItems().stream().limit(4).map(i -> i.getQuantity() + "× " + i.getItemName()).toList();
        int count = o.getItems().stream().mapToInt(OrderItem::getQuantity).sum();
        PickupDetails p = o.getPickupDetails();
        return new BoardCard(o.getOrderNumber(), o.getStatus().name(), o.getPaymentStatus().name(), o.getPaymentMethod().name(),
                o.getFulfilmentType().name(), money(o.getTotalAmount()), count, preview, o.getPlacedAt(), o.getScheduledFor(),
                o.getEstimatedReadyAt(), p == null ? null : p.getVehicleNumber(), p == null ? null : p.getCustomerArrivedAt(),
                o.getCompletedAt());
    }
}
