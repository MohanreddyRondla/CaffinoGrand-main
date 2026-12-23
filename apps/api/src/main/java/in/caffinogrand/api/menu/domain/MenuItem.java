package in.caffinogrand.api.menu.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * A dish. Items are archived (archivedAt) instead of deleted so past orders keep their link.
 * Prices are BigDecimal (numeric(12,2)) with an explicit currency.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "menu_items")
public class MenuItem extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false)
    private FoodCategory category;

    @Column(name = "name", nullable = false, length = 120)
    private String name;

    @Column(name = "slug", nullable = false, length = 140, unique = true)
    private String slug;

    @Column(name = "description", length = 500)
    private String description;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    @Enumerated(EnumType.STRING)
    @Column(name = "diet_type", nullable = false, length = 10)
    private DietType dietType;

    @Column(name = "base_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal basePrice;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "prep_time_minutes")
    private Integer prepTimeMinutes;

    /** "Available now" toggle in the admin. */
    @Column(name = "available", nullable = false)
    private boolean available = true;

    @Column(name = "featured", nullable = false)
    private boolean featured;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    /** Longer text for the dish page; the short description stays on cards. */
    @Column(name = "long_description", length = 2000)
    private String longDescription;

    /** Optional earlier price, shown struck through. Always higher than basePrice (database check). */
    @Column(name = "original_price", precision = 12, scale = 2)
    private BigDecimal originalPrice;

    @Column(name = "bestseller", nullable = false)
    private boolean bestseller;

    @Column(name = "new_arrival", nullable = false)
    private boolean newArrival;

    @Column(name = "dietary_info", length = 300)
    private String dietaryInfo;

    @Column(name = "archived_at")
    private Instant archivedAt;

    @OneToMany(mappedBy = "menuItem", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("kind asc, sortOrder asc")
    private List<MenuCustomization> customizations = new ArrayList<>();

    @OneToMany(mappedBy = "menuItem", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<MenuItemAvailability> availabilityWindows = new ArrayList<>();

    public MenuItem(FoodCategory category, String name, String slug, DietType dietType, BigDecimal basePrice) {
        this.category = category;
        this.name = name;
        this.slug = slug;
        this.dietType = dietType;
        this.basePrice = basePrice;
    }

    public MenuCustomization addCustomization(CustomizationKind kind, String name, BigDecimal priceAmount) {
        MenuCustomization c = new MenuCustomization(this, kind, name, priceAmount);
        customizations.add(c);
        return c;
    }
}
