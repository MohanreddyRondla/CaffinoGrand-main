package in.caffinogrand.api.orders.domain;

import in.caffinogrand.api.common.persistence.AppendOnlyEntity;
import in.caffinogrand.api.menu.domain.CustomizationKind;
import in.caffinogrand.api.menu.domain.MenuCustomization;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

/** Snapshot of a chosen portion or add-on. At most one PORTION per order line (database index). */
@Getter
@NoArgsConstructor
@Entity
@Table(name = "order_item_customizations")
public class OrderItemCustomization extends AppendOnlyEntity {

    @Setter(AccessLevel.PACKAGE)
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_item_id", nullable = false, updatable = false)
    private OrderItem orderItem;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "menu_customization_id", updatable = false)
    private MenuCustomization menuCustomization;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 10, updatable = false)
    private CustomizationKind kind;

    @Column(name = "name", nullable = false, length = 80, updatable = false)
    private String name;

    @Column(name = "price_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal priceAmount;

    @Column(name = "currency", nullable = false, length = 3, updatable = false)
    private String currency = "INR";

    public static OrderItemCustomization snapshotOf(MenuCustomization source) {
        OrderItemCustomization c = new OrderItemCustomization();
        c.menuCustomization = source;
        c.kind = source.getKind();
        c.name = source.getName();
        c.priceAmount = source.getPriceAmount();
        c.currency = source.getCurrency();
        return c;
    }
}
