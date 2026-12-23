package in.caffinogrand.api.partyhall.repository;

import in.caffinogrand.api.partyhall.domain.PartyHallBookingHistory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface PartyHallBookingHistoryRepository extends JpaRepository<PartyHallBookingHistory, UUID> {

    List<PartyHallBookingHistory> findByBookingIdOrderByCreatedAtAsc(UUID bookingId);
}
