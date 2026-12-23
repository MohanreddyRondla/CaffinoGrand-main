package in.caffinogrand.api.marketing.repository;

import in.caffinogrand.api.marketing.domain.CouponRedemption;
import in.caffinogrand.api.marketing.domain.RedemptionStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface CouponRedemptionRepository extends JpaRepository<CouponRedemption, UUID> {

    long countByCouponIdAndStatus(UUID couponId, RedemptionStatus status);

    long countByCouponIdAndCustomerIdAndStatus(UUID couponId, UUID customerId, RedemptionStatus status);

    Optional<CouponRedemption> findByOrderId(UUID orderId);
}
