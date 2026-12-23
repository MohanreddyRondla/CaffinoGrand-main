package in.caffinogrand.api.bookings.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A physical table. No tables are seeded; the owner configures the floor in the admin. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "restaurant_tables")
public class RestaurantTable extends BaseEntity {

    @Column(name = "code", nullable = false, length = 20, unique = true)
    private String code;

    @Column(name = "seating_area", length = 60)
    private String seatingArea;

    @Column(name = "min_capacity", nullable = false)
    private int minCapacity = 1;

    @Column(name = "max_capacity", nullable = false)
    private int maxCapacity;

    /** Can be joined with other tables for larger groups. */
    @Column(name = "combinable", nullable = false)
    private boolean combinable;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    public RestaurantTable(String code, int maxCapacity) {
        this.code = code;
        this.maxCapacity = maxCapacity;
    }
}
