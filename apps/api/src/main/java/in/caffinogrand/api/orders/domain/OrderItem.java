package in.caffinogrand.api.orders.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.menu.domain.DietType;
import in.caffinogrand.api.menu.domain.MenuItem;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * Order line with snapshots (name, diet type, unit price) taken at purchase time, so later menu
 * changes never alter past orders. unitPrice already includes the chosen portion and add-ons;
 * the database checks lineTotal = unitPrice × quantity.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "order_items")
public class OrderItem extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false, updatable = false)
    private Order order;

    /** Link to the live menu item; becomes null only if the item is ever hard-deleted. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "menu_item_id")
    private MenuItem menuItem;

    @Column(name = "item_name", nullable = false, length = 120)
    private String itemName;

    @Enumerated(EnumType.STRING)
    @Column(name = "diet_type", nullable = false, length = 10)
    private DietType dietType;

    @Column(name = "unit_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal unitPrice;

    @Column(name = "quantity", nullable = false)
    private int quantity;

    @Column(name = "line_total", nullable = false, precision = 12, scale = 2)
    private BigDecimal lineTotal;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "note", length = 200)
    private String note;

    @OneToMany(mappedBy = "orderItem", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<OrderItemCustomization> customizations = new ArrayList<>();

    /** Snapshot constructor: copies name, diet type and price from the menu item. */
    public static OrderItem snapshotOf(MenuItem menuItem, BigDecimal unitPrice, int quantity) {
        OrderItem item = new OrderItem();
        item.menuItem = menuItem;
        item.itemName = menuItem.getName();
        item.dietType = menuItem.getDietType();
        item.currency = menuItem.getCurrency();
        item.unitPrice = unitPrice;
        item.quantity = quantity;
        item.lineTotal = unitPrice.multiply(BigDecimal.valueOf(quantity));
        return item;
    }

    public OrderItemCustomization addCustomization(OrderItemCustomization customization) {
        customization.setOrderItem(this);
        customizations.add(customization);
        return customization;
    }
}
