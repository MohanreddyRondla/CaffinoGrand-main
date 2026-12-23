package in.caffinogrand.api.customers.repository;

import in.caffinogrand.api.customers.domain.CustomerNotificationPreference;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CustomerNotificationPreferenceRepository extends JpaRepository<CustomerNotificationPreference, UUID> {

    List<CustomerNotificationPreference> findByCustomerId(UUID customerId);
}
