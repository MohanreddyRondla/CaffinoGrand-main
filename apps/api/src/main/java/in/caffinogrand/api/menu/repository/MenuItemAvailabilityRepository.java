package in.caffinogrand.api.menu.repository;

import in.caffinogrand.api.menu.domain.MenuItemAvailability;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface MenuItemAvailabilityRepository extends JpaRepository<MenuItemAvailability, UUID> {

    List<MenuItemAvailability> findByMenuItemId(UUID menuItemId);
}
