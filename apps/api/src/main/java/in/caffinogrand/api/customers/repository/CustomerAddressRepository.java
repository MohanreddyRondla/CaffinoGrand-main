package in.caffinogrand.api.customers.repository;

import in.caffinogrand.api.customers.domain.CustomerAddress;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CustomerAddressRepository extends JpaRepository<CustomerAddress, UUID> {

    List<CustomerAddress> findByCustomerId(UUID customerId);

    /** Ownership-scoped lookup: another customer's address is simply "not found". */
    java.util.Optional<CustomerAddress> findByIdAndCustomerId(UUID id, UUID customerId);
}
