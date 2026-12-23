package in.caffinogrand.api.partyhall.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

/** Party hall package from the approved design ("[Package 1] ₹ [Price] / person, Min. [n] guests"). Not seeded. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "party_hall_packages")
public class PartyHallPackage extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "party_hall_id", nullable = false, updatable = false)
    private PartyHall partyHall;

    @Column(name = "name", nullable = false, length = 120)
    private String name;

    @Column(name = "description", columnDefinition = "text")
    private String description;

    @Column(name = "inclusions", columnDefinition = "text")
    private String inclusions;

    @Column(name = "price_per_person", precision = 12, scale = 2)
    private BigDecimal pricePerPerson;

    @Column(name = "min_guests")
    private Integer minGuests;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "active", nullable = false)
    private boolean active = true;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    public PartyHallPackage(PartyHall partyHall, String name) {
        this.partyHall = partyHall;
        this.name = name;
    }
}
