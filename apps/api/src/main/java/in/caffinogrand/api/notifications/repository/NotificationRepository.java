package in.caffinogrand.api.notifications.repository;

import in.caffinogrand.api.notifications.domain.Notification;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface NotificationRepository extends JpaRepository<Notification, UUID> {

    /** Outbox: due notifications that still need sending. */
    @Query("""
            select n from Notification n
             where n.status in (in.caffinogrand.api.notifications.domain.NotificationStatus.PENDING,
                                in.caffinogrand.api.notifications.domain.NotificationStatus.QUEUED)
               and n.scheduledAt <= :now
             order by n.scheduledAt""")
    List<Notification> findDue(@Param("now") Instant now, Limit limit);

    List<Notification> findByUserIdOrderByCreatedAtDesc(UUID userId);
}
