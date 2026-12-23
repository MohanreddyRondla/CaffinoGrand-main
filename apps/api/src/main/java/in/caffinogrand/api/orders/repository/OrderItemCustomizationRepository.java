package in.caffinogrand.api.orders.repository;

import in.caffinogrand.api.orders.domain.OrderItemCustomization;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface OrderItemCustomizationRepository extends JpaRepository<OrderItemCustomization, UUID> {

    List<OrderItemCustomization> findByOrderItemId(UUID orderItemId);
}
