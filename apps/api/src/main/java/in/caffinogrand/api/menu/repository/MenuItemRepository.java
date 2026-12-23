package in.caffinogrand.api.menu.repository;

import in.caffinogrand.api.menu.domain.MenuItem;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MenuItemRepository extends JpaRepository<MenuItem, UUID> {

    Optional<MenuItem> findBySlug(String slug);

    @Query("""
            select distinct m from MenuItem m left join fetch m.customizations
             where m.category.id = :categoryId and m.archivedAt is null
             order by m.sortOrder, m.name""")
    List<MenuItem> findListedByCategory(@Param("categoryId") UUID categoryId);

    /** Every listed item (not archived, in an active category) with its category and options, in one query. */
    @Query("""
            select distinct m from MenuItem m join fetch m.category c left join fetch m.customizations
             where m.archivedAt is null and c.active = true""")
    List<MenuItem> findAllListed();

    /** Loads items with their customisations for pricing a cart in one query. */
    @Query("""
            select distinct m from MenuItem m left join fetch m.customizations
             where m.id in :ids and m.archivedAt is null""")
    List<MenuItem> findForPricing(@Param("ids") List<UUID> ids);

    // ------------------------------------------------------------------ admin (Phase 10)

    boolean existsBySlug(String slug);

    /** One dish with its category and options (admin detail and edits). */
    @Query("select m from MenuItem m join fetch m.category left join fetch m.customizations where m.id = :id")
    Optional<MenuItem> findForAdmin(@Param("id") UUID id);

    /**
     * Admin list, filtered and paged in the database. {@code pattern} is a lower-case LIKE pattern
     * ("%" matches everything); {@code categoryId} is ignored when {@code anyCategory} is true.
     */
    @Query(value = """
            select m from MenuItem m join fetch m.category c
             where ((:archived = true and m.archivedAt is not null) or (:archived = false and m.archivedAt is null))
               and (:anyCategory = true or c.id = :categoryId)
               and m.available in :availability
               and (:featuredOnly = false or m.featured = true)
               and (lower(m.name) like :pattern escape '\\' or lower(coalesce(m.description, '')) like :pattern escape '\\')""",
            countQuery = """
            select count(m) from MenuItem m join m.category c
             where ((:archived = true and m.archivedAt is not null) or (:archived = false and m.archivedAt is null))
               and (:anyCategory = true or c.id = :categoryId)
               and m.available in :availability
               and (:featuredOnly = false or m.featured = true)
               and (lower(m.name) like :pattern escape '\\' or lower(coalesce(m.description, '')) like :pattern escape '\\')""")
    Page<MenuItem> searchForAdmin(@Param("archived") boolean archived, @Param("anyCategory") boolean anyCategory,
                                  @Param("categoryId") UUID categoryId, @Param("availability") Collection<Boolean> availability,
                                  @Param("featuredOnly") boolean featuredOnly, @Param("pattern") String pattern, Pageable page);

    /** Per category: [categoryId, dishes on the menu, archived dishes]. */
    @Query("""
            select m.category.id,
                   sum(case when m.archivedAt is null then 1 else 0 end),
                   sum(case when m.archivedAt is null then 0 else 1 end)
              from MenuItem m group by m.category.id""")
    List<Object[]> countByCategory();

    /** One row: [dishes, available, featured] among dishes that are not archived. */
    @Query("""
            select count(m),
                   coalesce(sum(case when m.available = true then 1 else 0 end), 0),
                   coalesce(sum(case when m.featured = true then 1 else 0 end), 0)
              from MenuItem m where m.archivedAt is null""")
    List<Object[]> liveCounts();

    long countByArchivedAtIsNotNull();

    long countByCategoryId(UUID categoryId);

    @Query("select m from MenuItem m join fetch m.category where m.archivedAt is null order by m.updatedAt desc")
    List<MenuItem> findRecentlyUpdated(Pageable page);

    /** How many past order lines reference the dish (history is never rewritten). */
    @Query("select count(oi) from OrderItem oi where oi.menuItem.id = :id")
    long countOrderLines(@Param("id") UUID id);
}
