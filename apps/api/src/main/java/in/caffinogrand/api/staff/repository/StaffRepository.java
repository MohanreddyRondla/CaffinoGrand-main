package in.caffinogrand.api.staff.repository;

import in.caffinogrand.api.staff.domain.Staff;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StaffRepository extends JpaRepository<Staff, UUID> {

    Optional<Staff> findByUserId(UUID userId);

    List<Staff> findByActiveTrueOrderByDisplayName();
}
