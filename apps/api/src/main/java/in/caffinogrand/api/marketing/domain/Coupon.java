package in.caffinogrand.api.marketing.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Discount code. The code is citext, so it is unique regardless of case. No coupons are seeded. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "coupons")
public class Coupon extends BaseEntity {

    @Column(name = "code", nullable = false, unique = true, columnDefinition = "citext")
    private String code;

    @Column(name = "description", length = 300)
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(name = "discount_type", nullable = false, length = 10)
    private DiscountType discountType;

    /** Percentage (0–100] for PERCENT, rupee amount for FLAT. */
    @Column(name = "discount_value", nullable = false, precision = 12, scale = 2)
    private BigDecimal discountValue;

    @Column(name = "max_discount_amount", precision = 12, scale = 2)
    private BigDecimal maxDiscountAmount;

    @Column(name = "min_order_amount", precision = 12, scale = 2)
    private BigDecimal minOrderAmount;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "valid_from")
    private Instant validFrom;

    @Column(name = "valid_until")
    private Instant validUntil;

    @Column(name = "usage_limit_total")
    private Integer usageLimitTotal;

    @Column(name = "usage_limit_per_customer")
    private Integer usageLimitPerCustomer;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    /** Short title customers see, e.g. "Welcome offer". */
    @Column(name = "name", length = 80)
    private String name;

    /** Staff only; never sent to customers. */
    @Column(name = "internal_notes", length = 500)
    private String internalNotes;

    @Column(name = "max_order_amount", precision = 12, scale = 2)
    private BigDecimal maxOrderAmount;

    @Enumerated(EnumType.STRING)
    @Column(name = "fulfilment_scope", nullable = false, length = 12)
    private FulfilmentScope fulfilmentScope = FulfilmentScope.BOTH;

    @Column(name = "min_item_quantity")
    private Integer minItemQuantity;

    @Column(name = "exclude_discounted_items", nullable = false)
    private boolean excludeDiscountedItems;

    /** Shown under "Available offers" in the cart. */
    @Column(name = "listed", nullable = false)
    private boolean listed;

    @Column(name = "created_by", updatable = false)
    private UUID createdBy;

    /** Categories and dishes this coupon is limited to or never discounts. No INCLUDE entries = whole menu. */
    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "coupon_targets", joinColumns = @JoinColumn(name = "coupon_id"))
    private List<CouponTarget> targets = new ArrayList<>();

    public Coupon(String code, DiscountType discountType, BigDecimal discountValue) {
        this.code = code;
        this.discountType = discountType;
        this.discountValue = discountValue;
    }
}
