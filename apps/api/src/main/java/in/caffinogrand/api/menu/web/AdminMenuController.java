package in.caffinogrand.api.menu.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.menu.service.MenuAdminService;
import in.caffinogrand.api.menu.service.MenuAdminService.ItemFilter;
import in.caffinogrand.api.menu.service.MenuAdminService.ItemSort;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AdminCategory;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AdminItem;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AdminItemDetail;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AvailabilityRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.CategoryOrderRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.CategoryRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.ItemOrderRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.ItemPage;
import in.caffinogrand.api.menu.web.AdminMenuDtos.ItemRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.MenuSummary;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/menu")
@Tag(name = "Admin – Menu", description = "Categories, dishes, portions, add-ons and availability. Reading needs menu.view; "
        + "changes need menu.manage; the availability switch needs menu.toggle_availability. Kitchen staff have none of these.")
public class AdminMenuController {

    private static final Set<String> AVAILABILITY = Set.of("ALL", "AVAILABLE", "UNAVAILABLE");

    private final MenuAdminService menu;

    public AdminMenuController(MenuAdminService menu) {
        this.menu = menu;
    }

    @GetMapping("/summary")
    @PreAuthorize("hasAuthority('menu.view')")
    @Operation(summary = "Menu counts and the most recently changed dishes")
    public ApiResponse<MenuSummary> summary() {
        return ApiResponse.ok(menu.summary());
    }

    // ------------------------------------------------------------------ categories

    @GetMapping("/categories")
    @PreAuthorize("hasAuthority('menu.view')")
    @Operation(summary = "Every category (active and inactive) in display order, with dish counts")
    public ApiResponse<List<AdminCategory>> categories(@RequestParam(required = false) String q) {
        return ApiResponse.ok(menu.categories(checkedQuery(q)));
    }

    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Create a category")
    public ApiResponse<AdminCategory> createCategory(@Valid @RequestBody CategoryRequest request) {
        return ApiResponse.ok(menu.createCategory(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/categories/order")
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Set the display order (every category id, in order)")
    public ApiResponse<List<AdminCategory>> reorder(@Valid @RequestBody CategoryOrderRequest request) {
        return ApiResponse.ok(menu.reorderCategories(CurrentUser.requireStaff(), request.ids()));
    }

    @PutMapping("/categories/{id}")
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Edit a category, or switch it on or off (an inactive category hides its dishes from customers)")
    public ApiResponse<AdminCategory> updateCategory(@PathVariable UUID id, @Valid @RequestBody CategoryRequest request) {
        return ApiResponse.ok(menu.updateCategory(CurrentUser.requireStaff(), id, request));
    }

    @DeleteMapping("/categories/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Delete a category that has never held a dish (409 CATEGORY_IN_USE otherwise)")
    public void deleteCategory(@PathVariable UUID id) {
        menu.deleteCategory(CurrentUser.requireStaff(), id);
    }

    // ------------------------------------------------------------------ dishes

    @GetMapping("/items")
    @PreAuthorize("hasAuthority('menu.view')")
    @Operation(summary = "Dishes, filtered, sorted and paged on the server")
    public ApiResponse<ItemPage> items(
            @RequestParam(required = false) @Parameter(description = "Search in name and description") String q,
            @RequestParam(required = false) @Parameter(description = "Category id") UUID category,
            @RequestParam(defaultValue = "ALL") @Parameter(description = "ALL, AVAILABLE or UNAVAILABLE") String availability,
            @RequestParam(defaultValue = "false") boolean featured,
            @RequestParam(defaultValue = "false") @Parameter(description = "Show archived dishes instead of the live menu") boolean archived,
            @RequestParam(defaultValue = "CATEGORY") @Parameter(description = "CATEGORY, NAME, PRICE_LOW, PRICE_HIGH or UPDATED") String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        String state = availability.trim().toUpperCase(Locale.ROOT);
        if (!AVAILABILITY.contains(state)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FILTER", "Unknown availability filter.");
        }
        ItemSort order;
        try {
            order = ItemSort.valueOf(sort.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SORT", "Unknown sort order.");
        }
        return ApiResponse.ok(menu.items(new ItemFilter(checkedQuery(q), category, state, featured, archived, order, page, size)));
    }

    @GetMapping("/items/{id}")
    @PreAuthorize("hasAuthority('menu.view')")
    @Operation(summary = "One dish with its portions and add-ons")
    public ApiResponse<AdminItemDetail> item(@PathVariable UUID id) {
        return ApiResponse.ok(menu.item(id));
    }

    @PostMapping("/items")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Create a dish")
    public ApiResponse<AdminItemDetail> createItem(@Valid @RequestBody ItemRequest request) {
        return ApiResponse.ok(menu.createItem(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/items/order")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Set the display order of one category's dishes (every dish id on the menu, in order; 409 ITEM_ORDER_STALE otherwise)")
    public void reorderItems(@Valid @RequestBody ItemOrderRequest request) {
        menu.reorderItems(CurrentUser.requireStaff(), request.categoryId(), request.ids());
    }

    @PutMapping("/items/{id}")
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Edit a dish. Past orders keep the name and price they were placed with.")
    public ApiResponse<AdminItemDetail> updateItem(@PathVariable UUID id, @Valid @RequestBody ItemRequest request) {
        return ApiResponse.ok(menu.updateItem(CurrentUser.requireStaff(), id, request));
    }

    @PatchMapping("/items/{id}/availability")
    @PreAuthorize("hasAuthority('menu.toggle_availability')")
    @Operation(summary = "Mark a dish available or unavailable. Unavailable dishes cannot be added to a cart or checked out.")
    public ApiResponse<AdminItem> availability(@PathVariable UUID id, @Valid @RequestBody AvailabilityRequest request) {
        return ApiResponse.ok(menu.setAvailability(CurrentUser.requireStaff(), id, request.available()));
    }

    @PostMapping("/items/{id}/archive")
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Take a dish off the menu (kept for order history; can be restored)")
    public ApiResponse<AdminItem> archive(@PathVariable UUID id) {
        return ApiResponse.ok(menu.archive(CurrentUser.requireStaff(), id));
    }

    @PostMapping("/items/{id}/restore")
    @PreAuthorize("hasAuthority('menu.manage')")
    @Operation(summary = "Put an archived dish back on the menu, switched off until staff make it available")
    public ApiResponse<AdminItem> restore(@PathVariable UUID id) {
        return ApiResponse.ok(menu.restore(CurrentUser.requireStaff(), id));
    }

    private static String checkedQuery(String q) {
        if (q != null && q.length() > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "QUERY_TOO_LONG", "Search text is too long.");
        }
        return q;
    }
}
