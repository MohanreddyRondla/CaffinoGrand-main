package in.caffinogrand.api.users.repository;

import in.caffinogrand.api.users.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {

    Optional<User> findByPhoneE164(String phoneE164);

    /**
     * Case-insensitive email lookup. The explicit cast matters: a plain derived query binds the
     * parameter as varchar, and PostgreSQL then compares citext = varchar as case-sensitive text.
     */
    @Query(value = "select * from users where email = cast(:email as citext)", nativeQuery = true)
    Optional<User> findByEmail(@Param("email") String email);

    /** Row lock so concurrent failed logins are counted exactly. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") UUID id);
}
