package in.caffinogrand.api.menu.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.menu.service.MenuQueryService;
import in.caffinogrand.api.menu.service.MenuQueryService.Filter;
import in.caffinogrand.api.menu.service.MenuQueryService.Sort;
import in.caffinogrand.api.menu.web.MenuDtos.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Locale;
import java.util.Set;

@RestController
@RequestMapping("/api/v1/public/menu")
@Tag(name = "Public – Menu", description = "Read-only menu for the website. Empty until the owner adds items.")
public class PublicMenuController {

    private static final Set<String> DIETS = Set.of("VEG", "NON_VEG", "EGG");

    private final MenuQueryService menu;

    public PublicMenuController(MenuQueryService menu) {
        this.menu = menu;
    }

    @GetMapping("/categories")
    @Operation(summary = "Active categories in display order, with item counts")
    public ApiResponse<List<CategoryDto>> categories() {
        return ApiResponse.ok(menu.categories());
    }

    @GetMapping("/items")
    @Operation(summary = "Listed menu items, optionally filtered")
    public ApiResponse<List<MenuItemSummary>> items(
            @RequestParam(required = false) @Parameter(description = "Category slug") String category,
            @RequestParam(required = false) @Parameter(description = "Search in name and description") String q,
            @RequestParam(required = false) @Parameter(description = "VEG, NON_VEG or EGG") String diet,
            @RequestParam(defaultValue = "false") boolean availableOnly,
            @RequestParam(defaultValue = "false") boolean featured,
            @RequestParam(defaultValue = "RECOMMENDED") @Parameter(description = "RECOMMENDED, PRICE_LOW, PRICE_HIGH, NAME") String sort) {
        if (q != null && q.length() > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "QUERY_TOO_LONG", "Search text is too long.");
        }
        String dietType = diet == null || diet.isBlank() ? null : diet.trim().toUpperCase(Locale.ROOT);
        if (dietType != null && !DIETS.contains(dietType)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DIET", "Unknown diet filter.");
        }
        Sort order;
        try {
            order = Sort.valueOf(sort.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SORT", "Unknown sort order.");
        }
        String slug = category == null || category.isBlank() ? null : category.trim();
        return ApiResponse.ok(menu.items(new Filter(slug, q, dietType, availableOnly, featured, order)));
    }

    @GetMapping("/items/{slug}")
    @Operation(summary = "One menu item with portions, add-ons and related items")
    public ApiResponse<MenuItemDetail> item(@PathVariable String slug) {
        return ApiResponse.ok(menu.item(slug));
    }
}
