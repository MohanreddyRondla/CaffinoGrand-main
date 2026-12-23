package in.caffinogrand.api.menu.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Admin menu API (Phase 10). Prices travel as decimal strings ("249.00") in both directions, so no
 * floating-point value ever represents money. There is no upload infrastructure yet
 * (docs/PHASE-10-ADMIN-AUDIT.md §4): an image is set as the path of a file shipped with the website
 * ("/menu/…") or an https address.
 *
 * In ItemRequest and CategoryRequest the fields added in Phase 11 (imageUrl, originalPrice, longDescription,
 * dietaryInfo) follow one rule so that older clients cannot wipe them by accident: null (left out) means
 * "leave as it is", an empty string means "clear it".
 */
public final class AdminMenuDtos {

    /** Up to 8 digits and at most 2 decimals; matches numeric(12,2) with room to spare. */
    public static final String PRICE_PATTERN = "^\\d{1,8}(\\.\\d{1,2})?$";
    /** Empty (clear) or a price. */
    public static final String OPTIONAL_PRICE_PATTERN = "^$|" + "^\\d{1,8}(\\.\\d{1,2})?$";
    /** Empty (clear), a site path ("/menu/dish.webp") or an https address. No other scheme, no "//host" shortcut. */
    public static final String IMAGE_PATTERN = "^$|^/(?!/)[A-Za-z0-9._~/%-]*$|^https://[^\\s\"'<>]+$";

    private AdminMenuDtos() {
    }

    // ------------------------------------------------------------------ overview

    public record RecentItem(UUID id, String name, String categoryName, String price, boolean available, Instant updatedAt) {
    }

    @Schema(description = "Counts from the database. Dishes exclude archived ones.")
    public record MenuSummary(long categories, long activeCategories, long items, long availableItems, long unavailableItems,
                              long featuredItems, long archivedItems, List<RecentItem> recentlyUpdated) {
    }

    // ------------------------------------------------------------------ categories

    public record AdminCategory(UUID id, String name, String slug, String description, String imageUrl, int sortOrder,
                                boolean active,
                                @Schema(description = "Dishes on the menu (not archived)") long itemCount,
                                @Schema(description = "Archived dishes that still belong to the category") long archivedItemCount,
                                @Schema(description = "True when the category has never held a dish, so it can be deleted") boolean deletable,
                                Instant updatedAt) {
    }

    public record CategoryRequest(
            @NotBlank(message = "Enter a category name") @Size(max = 80, message = "Keep the name under 80 characters") String name,
            @Size(max = 500, message = "Keep the description under 500 characters") String description,
            @Min(value = 0, message = "Use 0 or more") @Max(value = 9999, message = "Use 9999 or less") Integer sortOrder,
            Boolean active,
            @Size(max = 500, message = "Keep the image address under 500 characters")
            @Pattern(regexp = IMAGE_PATTERN, message = "Use a site path like /menu/starters.webp or an https address") String imageUrl) {
    }

    public record CategoryOrderRequest(@NotEmpty(message = "List every category") List<@NotNull UUID> ids) {
    }

    // ------------------------------------------------------------------ dishes

    public record AdminOption(UUID id,
                              @Schema(allowableValues = {"PORTION", "ADD_ON"}) String kind,
                              String name, String price, boolean isDefault, boolean available, int sortOrder) {
    }

    public record AdminItem(UUID id, String slug, String name, String description, String imageUrl,
                            @Schema(allowableValues = {"VEG", "NON_VEG", "EGG"}) String dietType,
                            @Schema(example = "249.00") String price, String currency, Integer prepTimeMinutes,
                            boolean available, boolean featured, int sortOrder, boolean archived,
                            UUID categoryId, String categoryName, boolean categoryActive,
                            int portionCount, int addOnCount, Instant updatedAt,
                            String originalPrice, boolean bestseller, boolean newArrival, String longDescription, String dietaryInfo) {
    }

    public record AdminItemDetail(AdminItem item, List<AdminOption> options,
                                  @Schema(description = "Times this dish appears on past orders. History is never changed by edits.")
                                  long timesOrdered) {
    }

    public record ItemPage(List<AdminItem> items, int page, int size, int totalPages, long total) {
    }

    public record OptionRequest(
            @Schema(description = "Existing option to update; omit to add a new one") UUID id,
            @NotNull(message = "Choose portion or add-on") @Pattern(regexp = "PORTION|ADD_ON", message = "Choose portion or add-on") String kind,
            @NotBlank(message = "Enter a name") @Size(max = 80, message = "Keep the name under 80 characters") String name,
            @NotNull(message = "Enter a price") @Pattern(regexp = PRICE_PATTERN, message = "Enter a price like 120 or 120.50") String price,
            Boolean isDefault,
            Boolean available) {
    }

    public record ItemRequest(
            @NotBlank(message = "Enter the dish name") @Size(max = 120, message = "Keep the name under 120 characters") String name,
            @NotNull(message = "Choose a category") UUID categoryId,
            @NotNull(message = "Enter a price") @Pattern(regexp = PRICE_PATTERN, message = "Enter a price like 249 or 249.50") String price,
            @Size(max = 500, message = "Keep the description under 500 characters") String description,
            @NotNull(message = "Choose veg, non-veg or egg") @Pattern(regexp = "VEG|NON_VEG|EGG", message = "Choose veg, non-veg or egg") String dietType,
            @Min(value = 1, message = "Use at least 1 minute") @Max(value = 600, message = "Use 600 minutes or less") Integer prepTimeMinutes,
            Boolean available,
            Boolean featured,
            @Min(value = 0, message = "Use 0 or more") @Max(value = 9999, message = "Use 9999 or less") Integer sortOrder,
            @Schema(description = "Portions and add-ons. Omit (null) to leave them unchanged; options left out of the list are retired.")
            @Size(max = 40, message = "Too many options") List<@Valid OptionRequest> options,
            @Size(max = 500, message = "Keep the image address under 500 characters")
            @Pattern(regexp = IMAGE_PATTERN, message = "Use a site path like /menu/paneer-tikka.webp or an https address") String imageUrl,
            @Pattern(regexp = OPTIONAL_PRICE_PATTERN, message = "Enter a price like 299 or 299.50") String originalPrice,
            Boolean bestseller,
            Boolean newArrival,
            @Size(max = 2000, message = "Keep the full description under 2000 characters") String longDescription,
            @Size(max = 300, message = "Keep the dietary information under 300 characters") String dietaryInfo) {
    }

    public record ItemOrderRequest(
            @NotNull(message = "Choose a category") UUID categoryId,
            @NotEmpty(message = "List every dish of the category") @Size(max = 500, message = "Too many dishes") List<@NotNull UUID> ids) {
    }

    public record AvailabilityRequest(@NotNull(message = "Say whether the dish is available") Boolean available) {
    }
}
