package in.caffinogrand.api.partyhall.repository;

import in.caffinogrand.api.partyhall.domain.PartyHall;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PartyHallRepository extends JpaRepository<PartyHall, UUID> {

    List<PartyHall> findByActiveTrue();

    /** Serialises approvals for the same hall; the EXCLUDE constraint remains the final guarantee. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select h from PartyHall h where h.id = :id")
    Optional<PartyHall> findByIdForUpdate(@Param("id") UUID id);
}
