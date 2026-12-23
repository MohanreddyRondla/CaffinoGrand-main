package in.caffinogrand.api.marketing.repository;

import in.caffinogrand.api.marketing.domain.Coupon;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CouponRepository extends JpaRepository<Coupon, UUID> {

    /**
     * Case-insensitive lookup. The cast to citext is required: a varchar parameter would make
     * PostgreSQL compare as case-sensitive text.
     */
    @Query(value = "select * from coupons where code = cast(:code as citext)", nativeQuery = true)
    Optional<Coupon> findByCode(@Param("code") String code);

    /** Locks the coupon while checking usage limits so two checkouts cannot exceed the limit. */
    @Query(value = "select * from coupons where code = cast(:code as citext) for update", nativeQuery = true)
    Optional<Coupon> findByCodeForUpdate(@Param("code") String code);

    List<Coupon> findAllByOrderByCreatedAtDesc();

    /** Coupons the restaurant chose to show under "Available offers". */
    List<Coupon> findByListedTrueAndActiveTrueOrderByCreatedAtDesc();
}
