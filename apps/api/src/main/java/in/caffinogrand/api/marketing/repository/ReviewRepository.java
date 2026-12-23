package in.caffinogrand.api.marketing.repository;

import in.caffinogrand.api.marketing.domain.Review;
import in.caffinogrand.api.marketing.domain.ReviewStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ReviewRepository extends JpaRepository<Review, UUID> {

    List<Review> findByStatusOrderByPublishedAtDesc(ReviewStatus status);

    boolean existsByOrderId(UUID orderId);
}
