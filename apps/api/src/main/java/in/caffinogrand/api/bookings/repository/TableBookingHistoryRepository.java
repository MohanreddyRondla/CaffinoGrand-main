package in.caffinogrand.api.bookings.repository;

import in.caffinogrand.api.bookings.domain.TableBookingHistory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TableBookingHistoryRepository extends JpaRepository<TableBookingHistory, UUID> {

    List<TableBookingHistory> findByBookingIdOrderByCreatedAtAsc(UUID bookingId);
}
