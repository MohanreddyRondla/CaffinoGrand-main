package in.caffinogrand.api.menu.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/** Portion or add-on of a menu item. See {@link CustomizationKind} for how priceAmount is applied. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "menu_customizations")
public class MenuCustomization extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "menu_item_id", nullable = false, updatable = false)
    private MenuItem menuItem;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 10)
    private CustomizationKind kind;

    @Column(name = "name", nullable = false, length = 80)
    private String name;

    @Column(name = "price_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal priceAmount = BigDecimal.ZERO;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    /** Pre-selected portion. Only one per item; only for PORTION. */
    @Column(name = "is_default", nullable = false)
    private boolean defaultOption;

    @Column(name = "available", nullable = false)
    private boolean available = true;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "archived_at")
    private Instant archivedAt;

    public MenuCustomization(MenuItem menuItem, CustomizationKind kind, String name, BigDecimal priceAmount) {
        this.menuItem = menuItem;
        this.kind = kind;
        this.name = name;
        this.priceAmount = priceAmount;
    }
}
