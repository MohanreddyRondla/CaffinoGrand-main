package in.caffinogrand.api.marketing.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.util.UUID;

/** One category or dish a coupon is limited to (INCLUDE) or never discounts (EXCLUDE). Exactly one id is set. */
@Getter
@NoArgsConstructor
@Embeddable
public class CouponTarget {

    public enum Mode { INCLUDE, EXCLUDE }

    @Enumerated(EnumType.STRING)
    @Column(name = "mode", nullable = false, length = 8)
    private Mode mode;

    @Column(name = "category_id")
    private UUID categoryId;

    @Column(name = "menu_item_id")
    private UUID menuItemId;

    private CouponTarget(Mode mode, UUID categoryId, UUID menuItemId) {
        this.mode = mode;
        this.categoryId = categoryId;
        this.menuItemId = menuItemId;
    }

    public static CouponTarget category(Mode mode, UUID categoryId) {
        return new CouponTarget(mode, categoryId, null);
    }

    public static CouponTarget item(Mode mode, UUID menuItemId) {
        return new CouponTarget(mode, null, menuItemId);
    }
}
