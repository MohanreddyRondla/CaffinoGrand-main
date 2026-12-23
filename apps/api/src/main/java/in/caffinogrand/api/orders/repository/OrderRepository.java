package in.caffinogrand.api.orders.repository;

import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OrderRepository extends JpaRepository<Order, UUID> {

    Optional<Order> findByOrderNumber(long orderNumber);

    Optional<Order> findByIdempotencyKey(String idempotencyKey);

    /** Row lock for status changes driven by payments/webhooks (serialises concurrent updates). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from Order o where o.id = :id")
    Optional<Order> findByIdForUpdate(@Param("id") UUID id);

    @Query("select o from Order o where o.status in :statuses order by o.createdAt")
    List<Order> findByStatusIn(@Param("statuses") Collection<OrderStatus> statuses);

    List<Order> findByCustomerIdOrderByCreatedAtDesc(UUID customerId);

    /** Online orders still waiting for payment that were created before {@code cutoff}. */
    @Query("""
            select o from Order o where o.status = in.caffinogrand.api.orders.domain.OrderStatus.PENDING_PAYMENT
               and o.createdAt < :cutoff order by o.createdAt""")
    List<Order> findPendingPaymentBefore(@Param("cutoff") Instant cutoff);

    /** Row lock by order number for every status, payment and handover change. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from Order o where o.orderNumber = :orderNumber")
    Optional<Order> findByOrderNumberForUpdate(@Param("orderNumber") long orderNumber);

    /** Kitchen board: live orders plus those completed, rejected or cancelled since {@code since}. */
    @Query("""
            select o from Order o
             where o.status in :active
                or (o.status in :closed and o.updatedAt >= :since)
             order by o.createdAt""")
    List<Order> findBoard(@Param("active") Collection<OrderStatus> active, @Param("closed") Collection<OrderStatus> closed,
                          @Param("since") Instant since);
}
