package in.caffinogrand.api.orders.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * Pickup information for an order (one per order). Drive-in requires a vehicle number, checked by
 * the database; customerArrivedAt is set by "I've arrived".
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "pickup_details")
public class PickupDetails extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false, unique = true, updatable = false)
    private Order order;

    @Enumerated(EnumType.STRING)
    @Column(name = "method", nullable = false, length = 20)
    private PickupMethod method;

    @Column(name = "vehicle_number", length = 20)
    private String vehicleNumber;

    @Column(name = "vehicle_description", length = 100)
    private String vehicleDescription;

    @Column(name = "pickup_slot_start")
    private Instant pickupSlotStart;

    @Column(name = "pickup_slot_end")
    private Instant pickupSlotEnd;

    @Column(name = "customer_arrived_at")
    private Instant customerArrivedAt;

    @Column(name = "handed_over_at")
    private Instant handedOverAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "handed_over_by_user_id")
    private User handedOverBy;

    @Enumerated(EnumType.STRING)
    @Column(name = "vehicle_type", length = 20)
    private VehicleType vehicleType;

    /** Wrong pickup-code attempts (the code is derived on the server and never stored). */
    @Column(name = "handover_failed_attempts", nullable = false)
    private int handoverFailedAttempts;

    public PickupDetails(PickupMethod method) {
        this.method = method;
    }
}
