package in.caffinogrand.api.menu.repository;

import in.caffinogrand.api.menu.domain.MenuCustomization;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface MenuCustomizationRepository extends JpaRepository<MenuCustomization, UUID> {

    List<MenuCustomization> findByMenuItemIdAndArchivedAtIsNullOrderBySortOrder(UUID menuItemId);

    /** Live option counts for a page of dishes: [menuItemId, kind, count]. One query for the whole page. */
    @Query("""
            select c.menuItem.id, c.kind, count(c) from MenuCustomization c
             where c.menuItem.id in :ids and c.archivedAt is null
             group by c.menuItem.id, c.kind""")
    List<Object[]> countLiveByItem(@Param("ids") Collection<UUID> ids);
}
