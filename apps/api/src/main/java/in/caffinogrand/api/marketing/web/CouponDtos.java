package in.caffinogrand.api.marketing.web;

import in.caffinogrand.api.marketing.domain.DiscountType;
import in.caffinogrand.api.marketing.domain.FulfilmentScope;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Admin coupon management (coupons.manage). Customer-facing coupon shapes live with the cart, in OrderDtos. */
public final class CouponDtos {

    private CouponDtos() {
    }

    public record CouponRequest(
            @NotBlank(message = "Enter a coupon code")
            @Pattern(regexp = "^[A-Za-z0-9_-]{3,30}$", message = "Use 3 to 30 letters, numbers, hyphens or underscores, with no spaces")
            String code,
            @Size(max = 80, message = "The title can be at most 80 characters") String name,
            @Size(max = 300, message = "The description can be at most 300 characters") String description,
            @Size(max = 500, message = "Notes can be at most 500 characters") String internalNotes,
            @NotNull(message = "Choose a discount type") DiscountType discountType,
            @NotNull(message = "Enter the discount") @DecimalMin(value = "0.01", message = "The discount must be more than 0")
            @Digits(integer = 10, fraction = 2, message = "Use at most 2 decimal places") BigDecimal discountValue,
            @DecimalMin(value = "0.01", message = "Must be more than 0") @Digits(integer = 10, fraction = 2, message = "Use at most 2 decimal places") BigDecimal maxDiscountAmount,
            @DecimalMin(value = "0.00", message = "Cannot be negative") @Digits(integer = 10, fraction = 2, message = "Use at most 2 decimal places") BigDecimal minOrderAmount,
            @DecimalMin(value = "0.01", message = "Must be more than 0") @Digits(integer = 10, fraction = 2, message = "Use at most 2 decimal places") BigDecimal maxOrderAmount,
            Instant validFrom,
            Instant validUntil,
            @Min(value = 1, message = "Must be at least 1") Integer usageLimitTotal,
            @Min(value = 1, message = "Must be at least 1") Integer usageLimitPerCustomer,
            @NotNull(message = "Choose which orders it applies to") FulfilmentScope fulfilmentScope,
            @Min(value = 1, message = "Must be at least 1") @Max(value = 99, message = "Can be at most 99") Integer minItemQuantity,
            @Schema(description = "Default false") Boolean excludeDiscountedItems,
            @Schema(description = "Show under Available offers in the cart. Default false") Boolean listed,
            @Schema(description = "Default true") Boolean active,
            @Size(max = 200) List<@NotNull UUID> includeCategoryIds,
            @Size(max = 500) List<@NotNull UUID> includeItemIds,
            @Size(max = 200) List<@NotNull UUID> excludeCategoryIds,
            @Size(max = 500) List<@NotNull UUID> excludeItemIds) {
    }

    public record StatusRequest(boolean active) {
    }

    @Schema(description = "status is worked out now: ACTIVE, SCHEDULED, EXPIRED, DISABLED or EXHAUSTED")
    public record CouponView(UUID id, String code, String name, String description, String internalNotes,
                             String discountType, String discountValue, String maxDiscountAmount, String headline,
                             String minOrderAmount, String maxOrderAmount, Instant validFrom, Instant validUntil,
                             Integer usageLimitTotal, Integer usageLimitPerCustomer, String fulfilmentScope,
                             Integer minItemQuantity, boolean excludeDiscountedItems, boolean listed, boolean active,
                             List<UUID> includeCategoryIds, List<UUID> includeItemIds,
                             List<UUID> excludeCategoryIds, List<UUID> excludeItemIds,
                             String status, long redemptions, String discountGiven, boolean used,
                             Instant createdAt, Instant updatedAt) {
    }

    public record Summary(long total, long active, long scheduled, long expired, long disabled, long exhausted,
                          long redemptions, String discountGiven) {
    }

    public record CouponList(Summary summary, List<CouponView> coupons) {
    }

    @Schema(description = "Cancelled or rejected orders release their coupon use: they are counted as reversed, not redeemed.")
    public record Analytics(long redemptions, long reversed, long uniqueCustomers, String orderValue, String discountGiven,
                            String averageOrderValue) {
    }

    public record RedemptionRow(long orderNumber, String customerName, String customerPhone, Instant redeemedAt,
                                String discountAmount, String orderSubtotal, String orderTotal, String status, String orderStatus) {
    }

    public record CouponDetail(CouponView coupon, Analytics analytics, List<RedemptionRow> redemptions, Instant from, Instant to) {
    }

    public record CategoryOption(UUID id, String name, boolean active) {
    }

    public record ItemOption(UUID id, String name, UUID categoryId) {
    }

    public record MenuOptions(List<CategoryOption> categories, List<ItemOption> items) {
    }
}
