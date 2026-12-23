package in.caffinogrand.api.marketing.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.orders.domain.Order;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Use of a coupon on an order (at most one per order). Usage limits count APPLIED rows; cancelling
 * an order sets REVERSED so the use no longer counts.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "coupon_redemptions")
public class CouponRedemption extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "coupon_id", nullable = false, updatable = false)
    private Coupon coupon;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false, unique = true, updatable = false)
    private Order order;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id", updatable = false)
    private Customer customer;

    @Column(name = "discount_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal discountAmount;

    @Column(name = "currency", nullable = false, length = 3, updatable = false)
    private String currency = "INR";

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private RedemptionStatus status = RedemptionStatus.APPLIED;

    @Column(name = "reversed_at")
    private Instant reversedAt;

    /** The customer's phone and the order's item subtotal when the coupon was used (for the coupon's history). */
    @Column(name = "customer_phone", length = 20, updatable = false)
    private String customerPhone;

    @Column(name = "order_subtotal", precision = 12, scale = 2, updatable = false)
    private BigDecimal orderSubtotal;

    public CouponRedemption(Coupon coupon, Order order, Customer customer, BigDecimal discountAmount) {
        this.coupon = coupon;
        this.order = order;
        this.customer = customer;
        this.discountAmount = discountAmount;
    }
}
