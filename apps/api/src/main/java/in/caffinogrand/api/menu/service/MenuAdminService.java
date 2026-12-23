package in.caffinogrand.api.menu.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.menu.domain.CustomizationKind;
import in.caffinogrand.api.menu.domain.DietType;
import in.caffinogrand.api.menu.domain.FoodCategory;
import in.caffinogrand.api.menu.domain.MenuCustomization;
import in.caffinogrand.api.menu.domain.MenuItem;
import in.caffinogrand.api.menu.repository.FoodCategoryRepository;
import in.caffinogrand.api.menu.repository.MenuCustomizationRepository;
import in.caffinogrand.api.menu.repository.MenuItemRepository;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AdminCategory;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AdminItem;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AdminItemDetail;
import in.caffinogrand.api.menu.web.AdminMenuDtos.AdminOption;
import in.caffinogrand.api.menu.web.AdminMenuDtos.CategoryRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.ItemPage;
import in.caffinogrand.api.menu.web.AdminMenuDtos.ItemRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.MenuSummary;
import in.caffinogrand.api.menu.web.AdminMenuDtos.OptionRequest;
import in.caffinogrand.api.menu.web.AdminMenuDtos.RecentItem;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Menu management for staff (Phase 10): categories, dishes, portions and add-ons, availability.
 *
 * <ul>
 *   <li>Nothing is seeded or invented: the menu is exactly what staff enter.</li>
 *   <li>Dishes are archived, never deleted, because past order lines point at them. A category can be
 *       deleted only when it has never held a dish; otherwise it is switched off.</li>
 *   <li>Past orders are untouched by any edit here: order lines keep their own name and price snapshot.</li>
 *   <li>Availability is enforced where it matters (cart quote and checkout re-price from the live menu),
 *       so this service only stores the switch.</li>
 *   <li>Every change is written to the audit log after the transaction commits.</li>
 * </ul>
 */
@Service
public class MenuAdminService {

    public enum ItemSort { CATEGORY, NAME, PRICE_LOW, PRICE_HIGH, UPDATED }

    /** @param availability ALL, AVAILABLE or UNAVAILABLE */
    public record ItemFilter(String query, UUID categoryId, String availability, boolean featuredOnly, boolean archived,
                             ItemSort sort, int page, int size) {
    }

    static final int MAX_PAGE_SIZE = 100;

    private final FoodCategoryRepository categories;
    private final MenuItemRepository items;
    private final MenuCustomizationRepository customizations;
    private final AuditService audit;
    private final Clock clock;

    public MenuAdminService(FoodCategoryRepository categories, MenuItemRepository items,
                            MenuCustomizationRepository customizations, AuditService audit, Clock clock) {
        this.categories = categories;
        this.items = items;
        this.customizations = customizations;
        this.audit = audit;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ overview

    @Transactional(readOnly = true)
    public MenuSummary summary() {
        List<FoodCategory> all = categories.findAll();
        Object[] live = items.liveCounts().getFirst();
        long total = number(live[0]);
        long available = number(live[1]);
        List<RecentItem> recent = items.findRecentlyUpdated(PageRequest.of(0, 5)).stream()
                .map(i -> new RecentItem(i.getId(), i.getName(), i.getCategory().getName(), i.getBasePrice().toPlainString(),
                        i.isAvailable(), i.getUpdatedAt()))
                .toList();
        return new MenuSummary(all.size(), all.stream().filter(FoodCategory::isActive).count(), total, available,
                total - available, number(live[2]), items.countByArchivedAtIsNotNull(), recent);
    }

    // ------------------------------------------------------------------ categories

    @Transactional(readOnly = true)
    public List<AdminCategory> categories(String query) {
        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        Map<UUID, long[]> counts = categoryCounts();
        return categories.findAllByOrderBySortOrderAscNameAsc().stream()
                .filter(c -> q.isEmpty() || c.getName().toLowerCase(Locale.ROOT).contains(q)
                        || (c.getDescription() != null && c.getDescription().toLowerCase(Locale.ROOT).contains(q)))
                .map(c -> dto(c, counts.get(c.getId())))
                .toList();
    }

    @Transactional
    public AdminCategory createCategory(AuthPrincipal staff, CategoryRequest req) {
        String name = req.name().trim();
        if (categories.findByNameIgnoreCase(name).isPresent()) {
            throw ApiException.conflict("CATEGORY_NAME_TAKEN", "A category with this name already exists.");
        }
        FoodCategory c = new FoodCategory(name, uniqueSlug(name, "category", 100, categories::existsBySlug));
        c.setDescription(blankToNull(req.description()));
        if (req.imageUrl() != null) c.setImageUrl(blankToNull(req.imageUrl()));
        c.setActive(req.active() == null || req.active());
        c.setSortOrder(req.sortOrder() != null ? req.sortOrder()
                : categories.findAll().stream().mapToInt(FoodCategory::getSortOrder).max().orElse(0) + 1);
        save(() -> categories.saveAndFlush(c));
        record(staff, AuditActions.MENU_CATEGORY_CREATED, "food_category", c.getId(), null, categoryMap(c));
        return dto(c, null);
    }

    @Transactional
    public AdminCategory updateCategory(AuthPrincipal staff, UUID id, CategoryRequest req) {
        FoodCategory c = categories.findById(id).orElseThrow(() -> ApiException.notFound("Category"));
        Map<String, Object> before = categoryMap(c);
        String name = req.name().trim();
        categories.findByNameIgnoreCase(name).filter(other -> !other.getId().equals(id)).ifPresent(other -> {
            throw ApiException.conflict("CATEGORY_NAME_TAKEN", "A category with this name already exists.");
        });
        // The slug (public URL) stays as it was, so links to the category keep working after a rename.
        c.setName(name);
        c.setDescription(blankToNull(req.description()));
        if (req.imageUrl() != null) c.setImageUrl(blankToNull(req.imageUrl()));
        if (req.sortOrder() != null) c.setSortOrder(req.sortOrder());
        if (req.active() != null) c.setActive(req.active());
        save(categories::flush);
        record(staff, AuditActions.MENU_CATEGORY_UPDATED, "food_category", c.getId(), before, categoryMap(c));
        return dto(c, categoryCounts().get(c.getId()));
    }

    /** Sets the display order to the given sequence. Every category must be listed exactly once. */
    @Transactional
    public List<AdminCategory> reorderCategories(AuthPrincipal staff, List<UUID> ids) {
        List<FoodCategory> all = categories.findAllByOrderBySortOrderAscNameAsc();
        Map<UUID, FoodCategory> byId = new HashMap<>();
        all.forEach(c -> byId.put(c.getId(), c));
        if (ids.size() != all.size() || new HashSet<>(ids).size() != ids.size() || !byId.keySet().containsAll(ids)) {
            throw new ApiException(org.springframework.http.HttpStatus.CONFLICT, "CATEGORY_ORDER_STALE",
                    "The category list has changed. Refresh and try again.");
        }
        List<String> before = all.stream().map(FoodCategory::getName).toList();
        for (int i = 0; i < ids.size(); i++) byId.get(ids.get(i)).setSortOrder(i + 1);
        categories.flush();
        record(staff, AuditActions.MENU_CATEGORIES_REORDERED, "food_category", null, Map.of("order", before),
                Map.of("order", ids.stream().map(i -> byId.get(i).getName()).toList()));
        return categories(null);
    }

    @Transactional
    public void deleteCategory(AuthPrincipal staff, UUID id) {
        FoodCategory c = categories.findById(id).orElseThrow(() -> ApiException.notFound("Category"));
        if (items.countByCategoryId(id) > 0) {
            throw ApiException.conflict("CATEGORY_IN_USE",
                    "This category has dishes, or archived dishes that past orders refer to. Switch it off instead of deleting it.");
        }
        Map<String, Object> before = categoryMap(c);
        categories.delete(c);
        categories.flush();
        record(staff, AuditActions.MENU_CATEGORY_DELETED, "food_category", id, before, null);
    }

    // ------------------------------------------------------------------ dishes

    @Transactional(readOnly = true)
    public ItemPage items(ItemFilter f) {
        Set<Boolean> availability = switch (f.availability() == null ? "ALL" : f.availability()) {
            case "AVAILABLE" -> Set.of(true);
            case "UNAVAILABLE" -> Set.of(false);
            default -> Set.of(true, false);
        };
        Sort sort = switch (f.sort() == null ? ItemSort.CATEGORY : f.sort()) {
            case NAME -> Sort.by(Sort.Order.asc("name").ignoreCase());
            case PRICE_LOW -> Sort.by("basePrice", "name");
            case PRICE_HIGH -> Sort.by(Sort.Order.desc("basePrice"), Sort.Order.asc("name"));
            case UPDATED -> Sort.by(Sort.Order.desc("updatedAt"));
            case CATEGORY -> Sort.by("category.sortOrder", "category.name", "sortOrder", "name");
        };
        int size = Math.min(Math.max(f.size(), 1), MAX_PAGE_SIZE);
        Page<MenuItem> page = items.searchForAdmin(f.archived(), f.categoryId() == null,
                f.categoryId() == null ? new UUID(0, 0) : f.categoryId(), availability, f.featuredOnly(),
                likePattern(f.query()), PageRequest.of(Math.max(f.page(), 0), size, sort));
        // Option counts for the rows on this page in one query (no per-row loading).
        Map<UUID, int[]> optionCounts = new HashMap<>();
        if (!page.isEmpty()) {
            for (Object[] row : customizations.countLiveByItem(page.getContent().stream().map(MenuItem::getId).toList())) {
                int[] counts = optionCounts.computeIfAbsent((UUID) row[0], k -> new int[2]);
                counts[row[1] == CustomizationKind.PORTION ? 0 : 1] = (int) number(row[2]);
            }
        }
        List<AdminItem> rows = page.getContent().stream().map(i -> {
            int[] counts = optionCounts.getOrDefault(i.getId(), new int[2]);
            return dto(i, counts[0], counts[1]);
        }).toList();
        return new ItemPage(rows, page.getNumber(), size, page.getTotalPages(), page.getTotalElements());
    }

    @Transactional(readOnly = true)
    public AdminItemDetail item(UUID id) {
        MenuItem item = items.findForAdmin(id).orElseThrow(() -> ApiException.notFound("Dish"));
        return detail(item);
    }

    @Transactional
    public AdminItemDetail createItem(AuthPrincipal staff, ItemRequest req) {
        FoodCategory category = categories.findById(req.categoryId())
                .orElseThrow(() -> new FieldValidationException("categoryId", "Choose a category from the list."));
        String name = req.name().trim();
        MenuItem item = new MenuItem(category, name, uniqueSlug(name, "dish", 140, items::existsBySlug),
                DietType.valueOf(req.dietType()), price(req.price(), "price"));
        apply(item, category, req);
        item.setSortOrder(req.sortOrder() == null ? nextPosition(category.getId()) : req.sortOrder());
        save(() -> items.saveAndFlush(item));
        if (req.options() != null) syncOptions(item, req.options());
        record(staff, AuditActions.MENU_ITEM_CREATED, "menu_item", item.getId(), null, itemMap(item));
        return detail(item);
    }

    @Transactional
    public AdminItemDetail updateItem(AuthPrincipal staff, UUID id, ItemRequest req) {
        MenuItem item = items.findForAdmin(id).orElseThrow(() -> ApiException.notFound("Dish"));
        if (item.getArchivedAt() != null) {
            throw ApiException.conflict("ITEM_ARCHIVED", "This dish is archived. Restore it before editing.");
        }
        Map<String, Object> before = itemMap(item);
        FoodCategory category = item.getCategory().getId().equals(req.categoryId()) ? item.getCategory()
                : categories.findById(req.categoryId())
                .orElseThrow(() -> new FieldValidationException("categoryId", "Choose a category from the list."));
        // The slug (public URL) is kept, so links and carts that hold the dish keep working after a rename.
        item.setName(req.name().trim());
        item.setDietType(DietType.valueOf(req.dietType()));
        item.setBasePrice(price(req.price(), "price"));
        boolean moved = !item.getCategory().getId().equals(category.getId());
        int position = moved ? nextPosition(category.getId()) : item.getSortOrder();
        apply(item, category, req);
        item.setSortOrder(position);
        if (req.sortOrder() != null) item.setSortOrder(req.sortOrder());
        save(items::flush);
        if (req.options() != null) syncOptions(item, req.options());
        record(staff, AuditActions.MENU_ITEM_UPDATED, "menu_item", item.getId(), before, itemMap(item));
        return detail(item);
    }

    /** Sets the order of one category's dishes. Every dish on the menu in that category must be listed exactly once. */
    @Transactional
    public void reorderItems(AuthPrincipal staff, UUID categoryId, List<UUID> ids) {
        FoodCategory category = categories.findById(categoryId).orElseThrow(() -> ApiException.notFound("Category"));
        List<MenuItem> all = items.findListedByCategory(categoryId);
        Map<UUID, MenuItem> byId = new HashMap<>();
        all.forEach(i -> byId.put(i.getId(), i));
        if (ids.size() != all.size() || new HashSet<>(ids).size() != ids.size() || !byId.keySet().containsAll(ids)) {
            throw ApiException.conflict("ITEM_ORDER_STALE", "The dishes in this category have changed. Refresh and try again.");
        }
        List<String> before = all.stream().map(MenuItem::getName).toList();
        for (int i = 0; i < ids.size(); i++) byId.get(ids.get(i)).setSortOrder(i + 1);
        items.flush();
        record(staff, AuditActions.MENU_ITEMS_REORDERED, "food_category", categoryId,
                Map.of("category", category.getName(), "order", before),
                Map.of("category", category.getName(), "order", ids.stream().map(i -> byId.get(i).getName()).toList()));
    }

    /** The "Available now" switch. Past and in-progress orders are not changed; new carts and checkouts are refused. */
    @Transactional
    public AdminItem setAvailability(AuthPrincipal staff, UUID id, boolean available) {
        MenuItem item = items.findForAdmin(id).orElseThrow(() -> ApiException.notFound("Dish"));
        if (item.getArchivedAt() != null) {
            throw ApiException.conflict("ITEM_ARCHIVED", "This dish is archived. Restore it first.");
        }
        if (item.isAvailable() != available) {
            item.setAvailable(available);
            items.flush();
            record(staff, AuditActions.MENU_ITEM_AVAILABILITY_CHANGED, "menu_item", item.getId(),
                    Map.of("dish", item.getName(), "available", !available), Map.of("dish", item.getName(), "available", available));
        }
        return dto(item);
    }

    /** Takes a dish off the menu without deleting it. Its order history stays intact. */
    @Transactional
    public AdminItem archive(AuthPrincipal staff, UUID id) {
        MenuItem item = items.findForAdmin(id).orElseThrow(() -> ApiException.notFound("Dish"));
        if (item.getArchivedAt() == null) {
            item.setArchivedAt(clock.instant());
            items.flush();
            record(staff, AuditActions.MENU_ITEM_ARCHIVED, "menu_item", item.getId(), null, Map.of("dish", item.getName()));
        }
        return dto(item);
    }

    @Transactional
    public AdminItem restore(AuthPrincipal staff, UUID id) {
        MenuItem item = items.findForAdmin(id).orElseThrow(() -> ApiException.notFound("Dish"));
        if (item.getArchivedAt() != null) {
            item.setArchivedAt(null);
            // Comes back switched off, so it is never on sale by surprise.
            item.setAvailable(false);
            items.flush();
            record(staff, AuditActions.MENU_ITEM_RESTORED, "menu_item", item.getId(), null, Map.of("dish", item.getName()));
        }
        return dto(item);
    }

    // ------------------------------------------------------------------ portions and add-ons

    /**
     * Makes the dish's live options equal to the request: listed ids are updated, new ones added and the rest
     * retired (archived, so past order lines keep their link). Done in two flushes because the database allows
     * one default portion and one live name per kind at any moment.
     */
    private void syncOptions(MenuItem item, List<OptionRequest> requested) {
        Set<String> names = new HashSet<>();
        int defaults = 0;
        for (int i = 0; i < requested.size(); i++) {
            OptionRequest o = requested.get(i);
            if (!names.add(o.kind() + "|" + o.name().trim().toLowerCase(Locale.ROOT))) {
                throw new FieldValidationException("options[" + i + "].name", "This name is used twice.");
            }
            boolean isDefault = Boolean.TRUE.equals(o.isDefault());
            if (isDefault && !"PORTION".equals(o.kind())) {
                throw new FieldValidationException("options[" + i + "].isDefault", "Only a portion can be the default.");
            }
            if (isDefault) defaults++;
        }
        if (defaults > 1) throw new FieldValidationException("options", "Choose one default portion.");

        Map<UUID, MenuCustomization> live = new LinkedHashMap<>();
        item.getCustomizations().stream().filter(c -> c.getArchivedAt() == null).forEach(c -> live.put(c.getId(), c));
        Set<UUID> kept = new HashSet<>();
        for (int i = 0; i < requested.size(); i++) {
            OptionRequest o = requested.get(i);
            if (o.id() == null) continue;
            MenuCustomization c = live.get(o.id());
            if (c == null) throw new FieldValidationException("options[" + i + "].id", "This option no longer exists. Refresh and try again.");
            if (c.getKind() != CustomizationKind.valueOf(o.kind())) {
                throw new FieldValidationException("options[" + i + "].kind", "An option cannot change between portion and add-on.");
            }
            kept.add(o.id());
        }
        // Pass 1: retire what was removed and clear every default, so pass 2 cannot collide.
        for (MenuCustomization c : live.values()) {
            c.setDefaultOption(false);
            if (!kept.contains(c.getId())) c.setArchivedAt(clock.instant());
        }
        save(items::flush);
        // Pass 2: apply the requested values and add the new options.
        for (int i = 0; i < requested.size(); i++) {
            OptionRequest o = requested.get(i);
            BigDecimal amount = price(o.price(), "options[" + i + "].price");
            MenuCustomization c = o.id() != null ? live.get(o.id())
                    : item.addCustomization(CustomizationKind.valueOf(o.kind()), o.name().trim(), amount);
            c.setName(o.name().trim());
            c.setPriceAmount(amount);
            c.setDefaultOption(Boolean.TRUE.equals(o.isDefault()));
            c.setAvailable(o.available() == null || o.available());
            c.setSortOrder(i + 1);
        }
        save(items::flush);
    }

    // ------------------------------------------------------------------ helpers

    private static void apply(MenuItem item, FoodCategory category, ItemRequest req) {
        item.setCategory(category);
        item.setDescription(blankToNull(req.description()));
        item.setPrepTimeMinutes(req.prepTimeMinutes());
        if (req.available() != null) item.setAvailable(req.available());
        if (req.featured() != null) item.setFeatured(req.featured());
        // Phase 11 fields: null = leave as it is, empty = clear (see AdminMenuDtos).
        if (req.bestseller() != null) item.setBestseller(req.bestseller());
        if (req.newArrival() != null) item.setNewArrival(req.newArrival());
        if (req.imageUrl() != null) item.setImageUrl(blankToNull(req.imageUrl()));
        if (req.longDescription() != null) item.setLongDescription(blankToNull(req.longDescription()));
        if (req.dietaryInfo() != null) item.setDietaryInfo(blankToNull(req.dietaryInfo()));
        if (req.originalPrice() != null) {
            item.setOriginalPrice(req.originalPrice().isBlank() ? null : price(req.originalPrice(), "originalPrice"));
        }
        // The "was" price must be higher than the price being saved (also a database check).
        if (item.getOriginalPrice() != null && item.getOriginalPrice().compareTo(item.getBasePrice()) <= 0) {
            throw new FieldValidationException("originalPrice", "The original price must be higher than the price. Clear it or raise it.");
        }
    }

    private static BigDecimal price(String value, String field) {
        try {
            return Money.round(new BigDecimal(value.trim()));
        } catch (NumberFormatException | ArithmeticException e) {
            throw new FieldValidationException(field, "Enter a price like 249 or 249.50.");
        }
    }

    /** Turns a database uniqueness failure into a clear conflict instead of a server error. */
    private static void save(Runnable work) {
        try {
            work.run();
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict("MENU_CONFLICT", "Another menu entry already uses this name. Choose a different name and try again.");
        }
    }

    /** Where a dish added to the category goes: after the last one, or 0 while the category has no chosen order (then it sorts by name). */
    private int nextPosition(UUID categoryId) {
        int last = items.findListedByCategory(categoryId).stream().mapToInt(MenuItem::getSortOrder).max().orElse(0);
        return last == 0 ? 0 : last + 1;
    }

    private Map<UUID, long[]> categoryCounts() {
        Map<UUID, long[]> counts = new HashMap<>();
        for (Object[] row : items.countByCategory()) counts.put((UUID) row[0], new long[]{number(row[1]), number(row[2])});
        return counts;
    }

    private static long number(Object value) {
        return value == null ? 0 : ((Number) value).longValue();
    }

    /** Lower-case LIKE pattern with the user's wildcards escaped; "%" (everything) for an empty search. */
    static String likePattern(String query) {
        if (query == null || query.isBlank()) return "%";
        String q = query.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return "%" + q + "%";
    }

    /** URL slug from a name ("Paneer Tikka (Half)" → "paneer-tikka-half"), made unique with a numeric suffix. */
    static String uniqueSlug(String name, String fallback, int maxLength, Predicate<String> taken) {
        String base = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-+|-+$)", "");
        if (base.isEmpty()) base = fallback;
        if (base.length() > maxLength - 6) base = base.substring(0, maxLength - 6).replaceAll("-+$", "");
        String slug = base;
        for (int n = 2; taken.test(slug); n++) slug = base + "-" + n;
        return slug;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static AdminCategory dto(FoodCategory c, long[] counts) {
        long live = counts == null ? 0 : counts[0];
        long archived = counts == null ? 0 : counts[1];
        return new AdminCategory(c.getId(), c.getName(), c.getSlug(), c.getDescription(), c.getImageUrl(), c.getSortOrder(),
                c.isActive(), live, archived, live + archived == 0, c.getUpdatedAt());
    }

    /** For a dish loaded with its options (detail and edits). */
    private static AdminItem dto(MenuItem i) {
        List<MenuCustomization> live = i.getCustomizations().stream().filter(c -> c.getArchivedAt() == null).toList();
        return dto(i, (int) live.stream().filter(c -> c.getKind() == CustomizationKind.PORTION).count(),
                (int) live.stream().filter(c -> c.getKind() == CustomizationKind.ADD_ON).count());
    }

    private static AdminItem dto(MenuItem i, int portions, int addOns) {
        return new AdminItem(i.getId(), i.getSlug(), i.getName(), i.getDescription(), i.getImageUrl(), i.getDietType().name(),
                i.getBasePrice().toPlainString(), i.getCurrency(), i.getPrepTimeMinutes(), i.isAvailable(), i.isFeatured(),
                i.getSortOrder(), i.getArchivedAt() != null, i.getCategory().getId(), i.getCategory().getName(),
                i.getCategory().isActive(), portions, addOns, i.getUpdatedAt(),
                i.getOriginalPrice() == null ? null : i.getOriginalPrice().toPlainString(), i.isBestseller(), i.isNewArrival(),
                i.getLongDescription(), i.getDietaryInfo());
    }

    private AdminItemDetail detail(MenuItem item) {
        List<AdminOption> options = new ArrayList<>(item.getCustomizations().stream()
                .filter(c -> c.getArchivedAt() == null)
                .sorted(Comparator.comparing(MenuCustomization::getKind).thenComparing(MenuCustomization::getSortOrder)
                        .thenComparing(MenuCustomization::getName))
                .map(c -> new AdminOption(c.getId(), c.getKind().name(), c.getName(), c.getPriceAmount().toPlainString(),
                        c.isDefaultOption(), c.isAvailable(), c.getSortOrder()))
                .toList());
        return new AdminItemDetail(dto(item), options, items.countOrderLines(item.getId()));
    }

    private static Map<String, Object> categoryMap(FoodCategory c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", c.getName());
        m.put("sortOrder", c.getSortOrder());
        m.put("active", c.isActive());
        m.put("descriptionSet", c.getDescription() != null);
        return m;
    }

    private static Map<String, Object> itemMap(MenuItem i) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dish", i.getName());
        m.put("category", i.getCategory().getName());
        m.put("price", i.getBasePrice().toPlainString());
        m.put("dietType", i.getDietType().name());
        m.put("available", i.isAvailable());
        m.put("featured", i.isFeatured());
        m.put("prepTimeMinutes", i.getPrepTimeMinutes());
        m.put("originalPrice", i.getOriginalPrice() == null ? null : i.getOriginalPrice().toPlainString());
        m.put("bestseller", i.isBestseller());
        m.put("newArrival", i.isNewArrival());
        m.put("image", i.getImageUrl());
        m.put("options", i.getCustomizations().stream().filter(c -> c.getArchivedAt() == null)
                .map(c -> c.getKind().name() + " " + c.getName() + " " + c.getPriceAmount().toPlainString()).toList());
        return m;
    }

    private void record(AuthPrincipal staff, String action, String entityType, UUID entityId, Map<String, ?> before, Map<String, ?> after) {
        AuditService.AuditEvent e = new AuditService.AuditEvent(action, ActorType.STAFF, staff.userId(), entityType, entityId, before, after);
        AfterCommit.run(() -> audit.record(e));
    }
}
