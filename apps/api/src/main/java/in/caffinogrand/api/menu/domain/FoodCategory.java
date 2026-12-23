package in.caffinogrand.api.menu.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Menu category (e.g. Starters, Biryani). Not seeded; created by the owner. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "food_categories")
public class FoodCategory extends BaseEntity {

    @Column(name = "name", nullable = false, length = 80)
    private String name;

    @Column(name = "slug", nullable = false, length = 100, unique = true)
    private String slug;

    @Column(name = "description", length = 500)
    private String description;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    public FoodCategory(String name, String slug) {
        this.name = name;
        this.slug = slug;
    }
}
