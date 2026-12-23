package in.caffinogrand.api.menu.repository;

import in.caffinogrand.api.menu.domain.FoodCategory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FoodCategoryRepository extends JpaRepository<FoodCategory, UUID> {

    Optional<FoodCategory> findBySlug(String slug);

    List<FoodCategory> findByActiveTrueOrderBySortOrderAscNameAsc();

    /** Every category, including inactive ones (admin). */
    List<FoodCategory> findAllByOrderBySortOrderAscNameAsc();

    Optional<FoodCategory> findByNameIgnoreCase(String name);

    boolean existsBySlug(String slug);
}
