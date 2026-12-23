package in.caffinogrand.api.menu.web;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;
import java.util.UUID;

/**
 * Public menu responses. Prices are decimal strings (e.g. "249.00") so the browser never does
 * floating-point arithmetic on money.
 */
public final class MenuDtos {

    private MenuDtos() {
    }

    public record CategoryDto(UUID id, String name, String slug, String description, String imageUrl,
                              @Schema(description = "Number of listed (non-archived) items") long itemCount) {
    }

    public record MenuItemSummary(
            UUID id, String slug, String name, String description, String imageUrl,
            @Schema(allowableValues = {"VEG", "NON_VEG", "EGG"}) String dietType,
            @Schema(example = "249.00") String price, String currency,
            @Schema(description = "\"Available now\" toggle set by the restaurant") boolean available,
            boolean featured, String categorySlug, String categoryName,
            @Schema(description = "True when the dish has portions or add-ons to choose, so it cannot be added in one tap") boolean hasOptions,
            @Schema(description = "Earlier price, shown struck through; null when there is none", example = "299.00") String originalPrice,
            boolean bestseller,
            boolean newArrival,
            Integer prepTimeMinutes) {
    }

    public record OptionDto(UUID id, String name,
                            @Schema(description = "Portion: replaces the base price. Add-on: added to it.") String price,
                            boolean isDefault, boolean available) {
    }

    public record MenuItemDetail(
            MenuItemSummary item,
            Integer prepTimeMinutes,
            String longDescription,
            String dietaryInfo,
            List<OptionDto> portions,
            List<OptionDto> addOns,
            @Schema(description = "Up to 4 other listed items from the same category") List<MenuItemSummary> related) {
    }
}
