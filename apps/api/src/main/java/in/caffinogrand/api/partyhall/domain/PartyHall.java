package in.caffinogrand.api.partyhall.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * The party hall. One placeholder row is seeded (V10); capacity, pricing and description stay
 * null until the owner supplies them. The schema supports more halls later.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "party_halls")
public class PartyHall extends BaseEntity {

    @Column(name = "name", nullable = false, length = 120, unique = true)
    private String name;

    @Column(name = "description", columnDefinition = "text")
    private String description;

    @Column(name = "min_guests")
    private Integer minGuests;

    @Column(name = "max_guests")
    private Integer maxGuests;

    @Column(name = "base_price", precision = 12, scale = 2)
    private BigDecimal basePrice;

    @Column(name = "price_per_person", precision = 12, scale = 2)
    private BigDecimal pricePerPerson;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "active", nullable = false)
    private boolean active = true;

    @OneToMany(mappedBy = "partyHall", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder asc")
    private List<PartyHallPackage> packages = new ArrayList<>();
}
