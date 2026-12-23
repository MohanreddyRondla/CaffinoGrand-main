package in.caffinogrand.api.settings.repository;

import in.caffinogrand.api.settings.domain.RestaurantSettings;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface RestaurantSettingsRepository extends JpaRepository<RestaurantSettings, UUID> {

    /** The single settings row (seeded by migration V10). */
    @Query("select s from RestaurantSettings s")
    Optional<RestaurantSettings> findSingleton();
}
