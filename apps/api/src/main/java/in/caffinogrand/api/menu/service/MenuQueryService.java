package in.caffinogrand.api.menu.service;

import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.menu.domain.CustomizationKind;
import in.caffinogrand.api.menu.domain.FoodCategory;
import in.caffinogrand.api.menu.domain.MenuCustomization;
import in.caffinogrand.api.menu.domain.MenuItem;
import in.caffinogrand.api.menu.repository.FoodCategoryRepository;
import in.caffinogrand.api.menu.repository.MenuItemRepository;
import in.caffinogrand.api.menu.web.MenuDtos.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Stream;

/**
 * Read-only public menu. Only active categories and non-archived items are listed. Nothing is
 * seeded: until the owner adds the menu (admin, Phase 8) every list is empty.
 */
@Service
@Transactional(readOnly = true)
public class MenuQueryService {

    public enum Sort { RECOMMENDED, PRICE_LOW, PRICE_HIGH, NAME }

    public record Filter(String categorySlug, String query, String dietType, boolean availableOnly, boolean featuredOnly, Sort sort) {
    }

    private final FoodCategoryRepository categories;
    private final MenuItemRepository items;

    public MenuQueryService(FoodCategoryRepository categories, MenuItemRepository items) {
        this.categories = categories;
        this.items = items;
    }

    public List<CategoryDto> categories() {
        Map<UUID, Long> counts = new HashMap<>();
        items.findAllListed().forEach(i -> counts.merge(i.getCategory().getId(), 1L, Long::sum));
        return categories.findByActiveTrueOrderBySortOrderAscNameAsc().stream()
                .map(c -> new CategoryDto(c.getId(), c.getName(), c.getSlug(), c.getDescription(), c.getImageUrl(),
                        counts.getOrDefault(c.getId(), 0L)))
                .toList();
    }

    public List<MenuItemSummary> items(Filter f) {
        if (f.categorySlug() != null && categories.findBySlug(f.categorySlug()).filter(FoodCategory::isActive).isEmpty()) {
            throw ApiException.notFound("Category");
        }
        String q = f.query() == null ? null : f.query().trim().toLowerCase(Locale.ROOT);
        Stream<MenuItem> s = items.findAllListed().stream()
                .filter(i -> f.categorySlug() == null || i.getCategory().getSlug().equals(f.categorySlug()))
                .filter(i -> q == null || q.isEmpty() || contains(i.getName(), q) || contains(i.getDescription(), q))
                .filter(i -> f.dietType() == null || i.getDietType().name().equals(f.dietType()))
                .filter(i -> !f.availableOnly() || i.isAvailable())
                .filter(i -> !f.featuredOnly() || i.isFeatured());
        Comparator<MenuItem> order = switch (f.sort() == null ? Sort.RECOMMENDED : f.sort()) {
            case PRICE_LOW -> Comparator.comparing(MenuItem::getBasePrice);
            case PRICE_HIGH -> Comparator.comparing(MenuItem::getBasePrice).reversed();
            case NAME -> Comparator.comparing(MenuItem::getName, String.CASE_INSENSITIVE_ORDER);
            case RECOMMENDED -> Comparator.comparing((MenuItem i) -> i.getCategory().getSortOrder())
                    .thenComparing(i -> i.getCategory().getName(), String.CASE_INSENSITIVE_ORDER)
                    .thenComparing(MenuItem::isFeatured, Comparator.reverseOrder())
                    .thenComparing(MenuItem::getSortOrder)
                    .thenComparing(MenuItem::getName, String.CASE_INSENSITIVE_ORDER);
        };
        return s.sorted(order).map(MenuQueryService::summary).toList();
    }

    public MenuItemDetail item(String slug) {
        MenuItem item = items.findBySlug(slug)
                .filter(i -> i.getArchivedAt() == null && i.getCategory().isActive())
                .orElseThrow(() -> ApiException.notFound("Menu item"));
        List<OptionDto> portions = options(item, CustomizationKind.PORTION);
        List<OptionDto> addOns = options(item, CustomizationKind.ADD_ON);
        List<MenuItemSummary> related = items.findListedByCategory(item.getCategory().getId()).stream()
                .filter(i -> !i.getId().equals(item.getId()))
                .limit(4)
                .map(MenuQueryService::summary)
                .toList();
        return new MenuItemDetail(summary(item), item.getPrepTimeMinutes(), item.getLongDescription(), item.getDietaryInfo(), portions, addOns, related);
    }

    private static List<OptionDto> options(MenuItem item, CustomizationKind kind) {
        return item.getCustomizations().stream()
                .filter(c -> c.getKind() == kind && c.getArchivedAt() == null)
                .sorted(Comparator.comparing(MenuCustomization::getSortOrder).thenComparing(MenuCustomization::getName))
                .map(c -> new OptionDto(c.getId(), c.getName(), c.getPriceAmount().toPlainString(), c.isDefaultOption(), c.isAvailable()))
                .toList();
    }

    static MenuItemSummary summary(MenuItem i) {
        return new MenuItemSummary(i.getId(), i.getSlug(), i.getName(), i.getDescription(), i.getImageUrl(),
                i.getDietType().name(), i.getBasePrice().toPlainString(), i.getCurrency(), i.isAvailable(), i.isFeatured(),
                i.getCategory().getSlug(), i.getCategory().getName(),
                i.getCustomizations().stream().anyMatch(c -> c.getArchivedAt() == null),
                i.getOriginalPrice() == null ? null : i.getOriginalPrice().toPlainString(), i.isBestseller(), i.isNewArrival(),
                i.getPrepTimeMinutes());
    }

    private static boolean contains(String text, String q) {
        return text != null && text.toLowerCase(Locale.ROOT).contains(q);
    }
}
