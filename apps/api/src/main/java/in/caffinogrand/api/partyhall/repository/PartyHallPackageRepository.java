package in.caffinogrand.api.partyhall.repository;

import in.caffinogrand.api.partyhall.domain.PartyHallPackage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface PartyHallPackageRepository extends JpaRepository<PartyHallPackage, UUID> {

    List<PartyHallPackage> findByPartyHallIdAndActiveTrueOrderBySortOrder(UUID partyHallId);

    List<PartyHallPackage> findByPartyHallIdOrderBySortOrderAscNameAsc(UUID partyHallId);

    boolean existsByPartyHallIdAndNameIgnoreCase(UUID partyHallId, String name);
}
