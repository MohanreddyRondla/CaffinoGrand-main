package in.caffinogrand.api.orders.repository;

import in.caffinogrand.api.orders.domain.PickupDetails;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface PickupDetailsRepository extends JpaRepository<PickupDetails, UUID> {

    Optional<PickupDetails> findByOrderId(UUID orderId);
}
