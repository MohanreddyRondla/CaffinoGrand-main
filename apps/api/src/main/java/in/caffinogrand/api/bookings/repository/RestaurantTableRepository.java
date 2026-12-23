package in.caffinogrand.api.bookings.repository;

import in.caffinogrand.api.bookings.domain.RestaurantTable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface RestaurantTableRepository extends JpaRepository<RestaurantTable, UUID> {

    List<RestaurantTable> findByActiveTrueOrderBySortOrderAscCodeAsc();

    List<RestaurantTable> findAllByOrderBySortOrderAscCodeAsc();

    boolean existsByCodeIgnoreCase(String code);

    /** All active tables, locked in id order (one lock order for every booking transaction). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from RestaurantTable t where t.active = true order by t.id")
    List<RestaurantTable> findActiveForUpdate();

    /**
     * Locks the tables being allocated, always in id order so two transactions cannot deadlock.
     * The EXCLUDE constraint is the final guarantee; the lock lets the booking service check
     * availability and allocate without racing, and return a friendly "slot just taken" message.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from RestaurantTable t where t.id in :ids order by t.id")
    List<RestaurantTable> findAllByIdForUpdate(@Param("ids") Collection<UUID> ids);
}
