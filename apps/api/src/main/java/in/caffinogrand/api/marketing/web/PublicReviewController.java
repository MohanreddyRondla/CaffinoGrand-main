package in.caffinogrand.api.marketing.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.marketing.domain.Review;
import in.caffinogrand.api.marketing.domain.ReviewStatus;
import in.caffinogrand.api.marketing.repository.ReviewRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

/**
 * Published guest reviews for the homepage testimonials. Only genuine reviews from customers that
 * staff have published are returned; the author is shown as first name + initial.
 */
@RestController
@RequestMapping("/api/v1/public/reviews")
@Tag(name = "Public – Reviews")
public class PublicReviewController {

    private final ReviewRepository reviews;

    public PublicReviewController(ReviewRepository reviews) {
        this.reviews = reviews;
    }

    public record PublicReview(int rating, String comment, String author, Instant publishedAt) {
    }

    @GetMapping
    @Transactional(readOnly = true)
    @Operation(summary = "Published reviews, newest first (empty until real reviews are published)")
    public ApiResponse<List<PublicReview>> published(@RequestParam(defaultValue = "6") int limit) {
        int n = Math.max(1, Math.min(limit, 20));
        return ApiResponse.ok(reviews.findByStatusOrderByPublishedAtDesc(ReviewStatus.PUBLISHED).stream()
                .limit(n)
                .map(r -> new PublicReview(r.getRating(), r.getComment(), author(r), r.getPublishedAt()))
                .toList());
    }

    /** "Asha Reddy" → "Asha R."; no name → "Guest". */
    static String author(Review r) {
        String name = r.getCustomer().getFullName();
        if (name == null || name.isBlank()) {
            return "Guest";
        }
        String[] parts = name.trim().split("\\s+");
        return parts.length == 1 ? parts[0] : parts[0] + " " + parts[parts.length - 1].charAt(0) + ".";
    }
}
