package in.caffinogrand.api.orders.domain;

import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.marketing.domain.Coupon;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Generated;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * A pickup order. Amounts are snapshots taken at checkout; the database checks
 * total = subtotal + tax + packaging - discount. The status (kitchen flow) and the payment
 * status are separate fields.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "orders")
public class Order extends BaseEntity {

    /** Human-friendly number from a database sequence ("Order #1234"). */
    @Generated
    @Column(name = "order_number", nullable = false, insertable = false, updatable = false)
    private Long orderNumber;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id")
    private Customer customer;

    @Column(name = "customer_name", nullable = false, length = 120)
    private String customerName;

    @Column(name = "customer_phone_e164", nullable = false, length = 16)
    private String customerPhoneE164;

    @Enumerated(EnumType.STRING)
    @Column(name = "fulfilment_type", nullable = false, length = 20)
    private FulfilmentType fulfilmentType;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private OrderStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", nullable = false, length = 20)
    private OrderPaymentMethod paymentMethod;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status", nullable = false, length = 20)
    private OrderPaymentStatus paymentStatus = OrderPaymentStatus.UNPAID;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "subtotal_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal subtotalAmount;

    @Column(name = "tax_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal taxAmount = BigDecimal.ZERO;

    @Column(name = "tax_rate_percent", precision = 5, scale = 2)
    private BigDecimal taxRatePercent;

    @Column(name = "packaging_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal packagingAmount = BigDecimal.ZERO;

    @Column(name = "discount_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal discountAmount = BigDecimal.ZERO;

    @Column(name = "total_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal totalAmount;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "coupon_id")
    private Coupon coupon;

    @Column(name = "coupon_code", length = 30)
    private String couponCode;

    @Column(name = "kitchen_note", length = 200)
    private String kitchenNote;

    /** Null = as soon as possible. */
    @Column(name = "scheduled_for")
    private Instant scheduledFor;

    @Column(name = "estimated_ready_at")
    private Instant estimatedReadyAt;

    @Column(name = "placed_at")
    private Instant placedAt;

    @Column(name = "accepted_at")
    private Instant acceptedAt;

    @Column(name = "ready_at")
    private Instant readyAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancellation_reason", length = 300)
    private String cancellationReason;

    /** Client-generated key: retrying checkout can never create a duplicate order. */
    @Column(name = "idempotency_key", nullable = false, length = 64, unique = true, updatable = false)
    private String idempotencyKey;

    /** SHA-256 of the normalised checkout request; a reused idempotency key must match it. */
    @Column(name = "checkout_fingerprint", length = 64, updatable = false)
    private String checkoutFingerprint;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<OrderItem> items = new ArrayList<>();

    @OneToOne(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    private PickupDetails pickupDetails;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL)
    @OrderBy("createdAt asc")
    private List<OrderStatusHistory> statusHistory = new ArrayList<>();

    public OrderItem addItem(OrderItem item) {
        item.setOrder(this);
        items.add(item);
        return item;
    }

    public PickupDetails attachPickupDetails(PickupDetails details) {
        details.setOrder(this);
        this.pickupDetails = details;
        return details;
    }

    /** Changes the status and appends a history row in the same unit of work. */
    public void transitionTo(OrderStatus next, ActorType actorType, User changedBy, String note) {
        OrderStatus previous = this.status;
        this.status = next;
        statusHistory.add(new OrderStatusHistory(this, previous, next, actorType, changedBy, note));
    }
}
