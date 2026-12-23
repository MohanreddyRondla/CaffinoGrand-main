package in.caffinogrand.api.auth.repository;

import in.caffinogrand.api.auth.domain.VerificationCode;
import in.caffinogrand.api.auth.domain.VerificationPurpose;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface VerificationCodeRepository extends JpaRepository<VerificationCode, UUID> {

    /** Locks the live code so concurrent verify attempts are counted correctly. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select v from VerificationCode v
             where v.phoneE164 = :phone and v.purpose = :purpose
               and v.consumedAt is null and v.invalidatedAt is null""")
    Optional<VerificationCode> findActiveForUpdate(@Param("phone") String phone, @Param("purpose") VerificationPurpose purpose);

    /** Must run before issuing a new code (the database allows only one live code). */
    @Modifying
    @Query("""
            update VerificationCode v set v.invalidatedAt = :now
             where v.phoneE164 = :phone and v.purpose = :purpose
               and v.consumedAt is null and v.invalidatedAt is null""")
    int invalidateActive(@Param("phone") String phone, @Param("purpose") VerificationPurpose purpose, @Param("now") Instant now);

    /** For rate limiting: codes issued to a phone since a point in time. */
    long countByPhoneE164AndCreatedAtAfter(String phoneE164, Instant since);

    /** Most recently issued code (by expiry, which is issue time + TTL from the application clock). */
    Optional<VerificationCode> findFirstByPhoneE164AndPurposeOrderByExpiresAtDesc(String phoneE164, VerificationPurpose purpose);

    /** Codes issued after (expiresAfter - TTL); used for the per-phone hourly cap. */
    long countByPhoneE164AndPurposeAndExpiresAtAfter(String phoneE164, VerificationPurpose purpose, Instant expiresAfter);
}
