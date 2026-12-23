package in.caffinogrand.api.web;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 10 menu management through the real HTTP stack (session, CSRF, method security) with PostgreSQL
 * and Redis: categories, dishes, portions and add-ons, availability, permissions, the audit trail, and
 * the guarantees for customers (unavailable dishes cannot be bought; past orders keep their snapshot).
 */
class MenuAdminApiTest extends WebIntegrationTest {

    static final String MENU = "/api/v1/admin/menu";

    @AfterEach
    void cleanMenu() {
        jdbc.execute("TRUNCATE payment_transactions, payments, coupon_redemptions, orders, menu_items, food_categories CASCADE");
        jdbc.update("update restaurant_settings set accepting_orders = false");
    }

    // ------------------------------------------------------------------ helpers

    private ApiClient owner() {
        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        return loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
    }

    private ApiClient manager() {
        createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        return loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
    }

    private ApiClient kitchen() {
        createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
        return loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
    }

    private static String category(String name) {
        return "{\"name\":\"" + name + "\"}";
    }

    private static String dish(String name, String categoryId, String price, String extra) {
        return "{\"name\":\"" + name + "\",\"categoryId\":\"" + categoryId + "\",\"price\":\"" + price + "\",\"dietType\":\"VEG\"" + extra + "}";
    }

    private String newCategory(ApiClient staff, String name) {
        var res = staff.post(MENU + "/categories", category(name));
        assertThat(res.status()).as(res.body()).isEqualTo(201);
        return res.json("$.data.id");
    }

    private String newDish(ApiClient staff, String name, String categoryId, String price) {
        var res = staff.post(MENU + "/items", dish(name, categoryId, price, ""));
        assertThat(res.status()).as(res.body()).isEqualTo(201);
        return res.json("$.data.item.id");
    }

    /** Search with the text passed as a real query parameter (so "%" and "_" arrive exactly as typed). */
    private static ApiClient.Response search(ApiClient staff, String q, boolean archived) {
        return staff.perform(MockMvcRequestBuilders.get(MENU + "/items").param("q", q).param("archived", String.valueOf(archived))
                .accept(MediaType.APPLICATION_JSON), false);
    }

    private static String cartLine(String itemId, int quantity) {
        return "{\"lines\":[{\"menuItemId\":\"" + itemId + "\",\"addOnIds\":[],\"quantity\":" + quantity + "}]}";
    }

    // ================================================================== categories

    @Nested
    class Categories {

        @Test
        void createEditSearchAndReorder() {
            ApiClient owner = owner();
            String starters = newCategory(owner, "Starters");
            String mains = newCategory(owner, "Main Course");
            String drinks = newCategory(owner, "Cold Drinks");

            var list = owner.get(MENU + "/categories");
            assertThat(list.<List<String>>json("$.data[*].name")).containsExactly("Starters", "Main Course", "Cold Drinks");
            assertThat(list.<List<String>>json("$.data[*].slug")).containsExactly("starters", "main-course", "cold-drinks");
            assertThat(list.<List<Boolean>>json("$.data[*].deletable")).containsOnly(true);

            assertThat(owner.get(MENU + "/categories?q=drink").<List<String>>json("$.data[*].name")).containsExactly("Cold Drinks");

            // Rename and add a description: the slug (public URL) does not change.
            var edited = owner.put(MENU + "/categories/" + mains, "{\"name\":\"Mains\",\"description\":\"  Rice and curries  \"}");
            assertThat(edited.status()).isEqualTo(200);
            assertThat(edited.<String>json("$.data.name")).isEqualTo("Mains");
            assertThat(edited.<String>json("$.data.slug")).isEqualTo("main-course");
            assertThat(edited.<String>json("$.data.description")).isEqualTo("Rice and curries");

            var reordered = owner.put(MENU + "/categories/order", "{\"ids\":[\"" + drinks + "\",\"" + starters + "\",\"" + mains + "\"]}");
            assertThat(reordered.<List<String>>json("$.data[*].name")).containsExactly("Cold Drinks", "Starters", "Mains");
            // The public menu follows the same order.
            assertThat(client().get("/api/v1/public/menu/categories").<List<String>>json("$.data[*].name"))
                    .containsExactly("Cold Drinks", "Starters", "Mains");

            // A stale list (a category missing) is refused instead of half-applied.
            assertThat(owner.put(MENU + "/categories/order", "{\"ids\":[\"" + drinks + "\",\"" + starters + "\"]}").errorCode())
                    .isEqualTo("CATEGORY_ORDER_STALE");
        }

        @Test
        void namesAreUniqueAndValidated() {
            ApiClient owner = owner();
            newCategory(owner, "Starters");
            assertThat(owner.post(MENU + "/categories", category("starters")).errorCode()).isEqualTo("CATEGORY_NAME_TAKEN");
            var blank = owner.post(MENU + "/categories", category("  "));
            assertThat(blank.status()).isEqualTo(400);
            assertThat(blank.<String>json("$.error.fields[0].field")).isEqualTo("name");
            assertThat(owner.post(MENU + "/categories", category("x".repeat(81))).errorCode()).isEqualTo("VALIDATION_FAILED");
            // Same name in another script still gets a usable, unique slug.
            String a = owner.post(MENU + "/categories", category("తెలుగు")).json("$.data.slug");
            String b = owner.post(MENU + "/categories", category("हिंदी")).json("$.data.slug");
            assertThat(a).isEqualTo("category");
            assertThat(b).isEqualTo("category-2");
        }

        @Test
        void aCategoryWithDishesIsSwitchedOffNotDeleted() {
            ApiClient owner = owner();
            String empty = newCategory(owner, "Empty");
            String used = newCategory(owner, "Used");
            String dish = newDish(owner, "Lassi", used, "80");

            assertThat(owner.delete(MENU + "/categories/" + empty).status()).isEqualTo(204);
            assertThat(owner.delete(MENU + "/categories/" + used).errorCode()).isEqualTo("CATEGORY_IN_USE");
            // Still refused after the dish is archived: past orders may refer to it.
            owner.post(MENU + "/items/" + dish + "/archive", null);
            assertThat(owner.delete(MENU + "/categories/" + used).errorCode()).isEqualTo("CATEGORY_IN_USE");
            owner.post(MENU + "/items/" + dish + "/restore", null);
            owner.patch(MENU + "/items/" + dish + "/availability", "{\"available\":true}");

            // Switching the category off hides its dishes from customers and makes them unorderable.
            assertThat(client().get("/api/v1/public/menu/items").<List<?>>json("$.data")).hasSize(1);
            var off = owner.put(MENU + "/categories/" + used, "{\"name\":\"Used\",\"active\":false}");
            assertThat(off.<Boolean>json("$.data.active")).isFalse();
            assertThat(client().get("/api/v1/public/menu/items").<List<?>>json("$.data")).isEmpty();
            assertThat(client().post("/api/v1/cart/quote", cartLine(dish, 1)).<String>json("$.data.lines[0].issue")).isEqualTo("ITEM_NOT_FOUND");
            // The admin still lists it, flagged as being in an inactive category.
            assertThat(owner.get(MENU + "/items").<Boolean>json("$.data.items[0].categoryActive")).isFalse();
        }
    }

    // ================================================================== dishes

    @Nested
    class Dishes {

        @Test
        void createEditAndReadBackWithExactMoney() {
            ApiClient owner = owner();
            String starters = newCategory(owner, "Starters");
            String mains = newCategory(owner, "Mains");

            var created = owner.post(MENU + "/items", dish("Paneer Tikka (Half)", starters, "249.5",
                    ",\"description\":\"Char-grilled\",\"prepTimeMinutes\":15,\"featured\":true"));
            assertThat(created.status()).as(created.body()).isEqualTo(201);
            String id = created.json("$.data.item.id");
            assertThat(created.<String>json("$.data.item.price")).isEqualTo("249.50");
            assertThat(created.<String>json("$.data.item.slug")).isEqualTo("paneer-tikka-half");
            assertThat(created.<Boolean>json("$.data.item.available")).isTrue();
            assertThat(created.<Boolean>json("$.data.item.featured")).isTrue();
            assertThat(created.<Integer>json("$.data.timesOrdered")).isZero();
            assertThat(jdbc.queryForObject("select base_price::text from menu_items", String.class)).isEqualTo("249.50");

            var updated = owner.put(MENU + "/items/" + id, "{\"name\":\"Paneer Tikka\",\"categoryId\":\"" + mains
                    + "\",\"price\":\"275\",\"dietType\":\"VEG\",\"featured\":false}");
            assertThat(updated.status()).as(updated.body()).isEqualTo(200);
            assertThat(updated.<String>json("$.data.item.name")).isEqualTo("Paneer Tikka");
            assertThat(updated.<String>json("$.data.item.slug")).isEqualTo("paneer-tikka-half"); // URL kept
            assertThat(updated.<String>json("$.data.item.price")).isEqualTo("275.00");
            assertThat(updated.<String>json("$.data.item.categoryName")).isEqualTo("Mains");
            assertThat(updated.<Object>json("$.data.item.description")).isNull();
            assertThat(updated.<Object>json("$.data.item.prepTimeMinutes")).isNull();

            // The public menu shows exactly what was saved.
            var item = client().get("/api/v1/public/menu/items/paneer-tikka-half");
            assertThat(item.<String>json("$.data.item.price")).isEqualTo("275.00");
            assertThat(item.<String>json("$.data.item.categoryName")).isEqualTo("Mains");
        }

        @Test
        void dishesAreReorderedWithinTheirCategory() {
            ApiClient owner = owner();
            String starters = newCategory(owner, "Starters");
            String mains = newCategory(owner, "Mains");
            String a = newDish(owner, "Apple", starters, "10");
            String b = newDish(owner, "Banana", starters, "10");
            String c = newDish(owner, "Cherry", starters, "10");
            String other = newDish(owner, "Other", mains, "10");
            java.util.function.Function<String, String> body = list -> "{\"categoryId\":\"" + starters + "\",\"ids\":[" + list + "]}";
            String q = "\"";

            var done = owner.put(MENU + "/items/order", body.apply(q + c + "\",\"" + a + "\",\"" + b + q));
            assertThat(done.status()).as(done.body()).isEqualTo(204);
            assertThat(owner.get(MENU + "/items?category=" + starters).<List<String>>json("$.data.items[*].name")).containsExactly("Cherry", "Apple", "Banana");
            // Customers see the same order at once.
            assertThat(client().get("/api/v1/public/menu/items?category=starters").<List<String>>json("$.data[*].name")).containsExactly("Cherry", "Apple", "Banana");
            assertThat(jdbc.queryForObject("select count(*) from audit_logs where action = 'menu.items_reordered'", Long.class)).isEqualTo(1);

            // A new dish, or one moved in from another category, goes to the end.
            newDish(owner, "Aaa", starters, "10");
            owner.put(MENU + "/items/" + other, dish("Other", starters, "10", ""));
            assertThat(owner.get(MENU + "/items?category=" + starters).<List<String>>json("$.data.items[*].name"))
                    .containsExactly("Cherry", "Apple", "Banana", "Aaa", "Other");

            // A list that is out of date, repeats a dish or is empty is refused and changes nothing.
            assertThat(owner.put(MENU + "/items/order", body.apply(q + a + "\",\"" + b + q)).errorCode()).isEqualTo("ITEM_ORDER_STALE");
            assertThat(owner.put(MENU + "/items/order", body.apply("")).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(manager().put(MENU + "/items/order", body.apply(q + a + q)).status()).isIn(403, 409);
            assertThat(kitchen().put(MENU + "/items/order", body.apply(q + a + q)).status()).isEqualTo(403);
            assertThat(owner.get(MENU + "/items?category=" + starters).<List<String>>json("$.data.items[0:1].name")).containsExactly("Cherry");
        }

        @Test
        void aDishWithoutAPrintedPriceCannotBeOrdered() {
            ApiClient owner = owner();
            String water = newDish(owner, "Water Bottle", newCategory(owner, "Beverages"), "0");
            var quote = client().post("/api/v1/cart/quote", cartLine(water, 2));
            assertThat(quote.<String>json("$.data.lines[0].issue")).isEqualTo("PRICE_ON_REQUEST");
            assertThat(quote.<String>json("$.data.charges.subtotal")).isEqualTo("0.00");
            // Once staff enter a price it can be ordered.
            owner.put(MENU + "/items/" + water, "{\"name\":\"Water Bottle\",\"categoryId\":\""
                    + jdbc.queryForObject("select id::text from food_categories", String.class) + "\",\"price\":\"20\",\"dietType\":\"VEG\"}");
            assertThat(client().post("/api/v1/cart/quote", cartLine(water, 2)).<String>json("$.data.charges.subtotal")).isEqualTo("40.00");
        }

        @Test
        void pricesAndFieldsAreValidated() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Starters");
            for (String bad : new String[]{"-5", "12.345", "abc", "1e3", "", "1234567890"}) {
                var res = owner.post(MENU + "/items", dish("Dish", cat, bad, ""));
                assertThat(res.status()).as("price " + bad).isEqualTo(400);
                assertThat(res.<List<String>>json("$.error.fields[*].field")).as("price " + bad).contains("price");
            }
            assertThat(owner.post(MENU + "/items", dish("", cat, "10", "")).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(owner.post(MENU + "/items", dish("Dish", UUID.randomUUID().toString(), "10", ""))
                    .<String>json("$.error.fields[0].field")).isEqualTo("categoryId");
            assertThat(owner.post(MENU + "/items", "{\"name\":\"Dish\",\"categoryId\":\"" + cat + "\",\"price\":\"10\",\"dietType\":\"FISH\"}")
                    .errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(owner.post(MENU + "/items", dish("Dish", cat, "10", ",\"prepTimeMinutes\":0")).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(owner.post(MENU + "/items", dish("Dish", cat, "0", "")).status()).isEqualTo(201); // 0 = no printed price ("MRP"): listed, not orderable
            assertThat(jdbc.queryForObject("select count(*) from menu_items", Long.class)).isEqualTo(1);
        }

        @Test
        void presentationFieldsAreSavedPublishedKeptAndCleared() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Starters");

            // A new dish has none of them.
            String plain = newDish(owner, "Plain Dish", cat, "100");
            var listed = client().get("/api/v1/public/menu/items");
            assertThat(listed.<Object>json("$.data[0].originalPrice")).isNull();
            assertThat(listed.<Boolean>json("$.data[0].bestseller")).isFalse();
            assertThat(listed.<Boolean>json("$.data[0].newArrival")).isFalse();

            var created = owner.post(MENU + "/items", dish("Rich Dish", cat, "249",
                    ",\"description\":\"Short\",\"longDescription\":\"A longer story about the dish.\",\"originalPrice\":\"299.5\","
                            + "\"bestseller\":true,\"newArrival\":true,\"dietaryInfo\":\"Contains dairy\",\"imageUrl\":\"/menu/rich-dish.webp\",\"prepTimeMinutes\":20"));
            assertThat(created.status()).as(created.body()).isEqualTo(201);
            String id = created.json("$.data.item.id");
            assertThat(created.<String>json("$.data.item.originalPrice")).isEqualTo("299.50");
            assertThat(created.<Boolean>json("$.data.item.bestseller")).isTrue();
            assertThat(created.<Boolean>json("$.data.item.newArrival")).isTrue();
            assertThat(created.<String>json("$.data.item.longDescription")).isEqualTo("A longer story about the dish.");
            assertThat(created.<String>json("$.data.item.dietaryInfo")).isEqualTo("Contains dairy");
            assertThat(created.<String>json("$.data.item.imageUrl")).isEqualTo("/menu/rich-dish.webp");

            // Published to customers: flags and "was" price on the list, the long text on the dish page.
            var page = client().get("/api/v1/public/menu/items/rich-dish");
            assertThat(page.<String>json("$.data.item.originalPrice")).isEqualTo("299.50");
            assertThat(page.<String>json("$.data.item.price")).isEqualTo("249.00");
            assertThat(page.<Boolean>json("$.data.item.bestseller")).isTrue();
            assertThat(page.<Boolean>json("$.data.item.newArrival")).isTrue();
            assertThat(page.<String>json("$.data.item.imageUrl")).isEqualTo("/menu/rich-dish.webp");
            assertThat(page.<Integer>json("$.data.item.prepTimeMinutes")).isEqualTo(20);
            assertThat(page.<String>json("$.data.longDescription")).isEqualTo("A longer story about the dish.");
            assertThat(page.<String>json("$.data.dietaryInfo")).isEqualTo("Contains dairy");

            // An edit that leaves the new fields out (an older client) keeps them.
            String base = "{\"name\":\"Rich Dish\",\"categoryId\":\"" + cat + "\",\"price\":\"249\",\"dietType\":\"VEG\"";
            var kept = owner.put(MENU + "/items/" + id, base + "}");
            assertThat(kept.status()).as(kept.body()).isEqualTo(200);
            assertThat(kept.<String>json("$.data.item.originalPrice")).isEqualTo("299.50");
            assertThat(kept.<Boolean>json("$.data.item.bestseller")).isTrue();
            assertThat(kept.<String>json("$.data.item.imageUrl")).isEqualTo("/menu/rich-dish.webp");
            assertThat(kept.<String>json("$.data.item.longDescription")).isEqualTo("A longer story about the dish.");

            // Empty strings clear; false switches a flag off.
            var cleared = owner.put(MENU + "/items/" + id, base
                    + ",\"originalPrice\":\"\",\"imageUrl\":\"\",\"longDescription\":\"\",\"dietaryInfo\":\"\",\"bestseller\":false,\"newArrival\":false}");
            assertThat(cleared.status()).as(cleared.body()).isEqualTo(200);
            assertThat(cleared.<Object>json("$.data.item.originalPrice")).isNull();
            assertThat(cleared.<Object>json("$.data.item.imageUrl")).isNull();
            assertThat(cleared.<Object>json("$.data.item.longDescription")).isNull();
            assertThat(cleared.<Object>json("$.data.item.dietaryInfo")).isNull();
            assertThat(cleared.<Boolean>json("$.data.item.bestseller")).isFalse();
            assertThat(cleared.<Boolean>json("$.data.item.newArrival")).isFalse();

            // The "was" price must be higher than the price, whichever of the two is being changed.
            for (String bad : new String[]{"249", "100"}) {
                var res = owner.put(MENU + "/items/" + id, base + ",\"originalPrice\":\"" + bad + "\"}");
                assertThat(res.status()).as("original " + bad).isEqualTo(400);
                assertThat(res.<String>json("$.error.fields[0].field")).isEqualTo("originalPrice");
            }
            assertThat(owner.put(MENU + "/items/" + id, base + ",\"originalPrice\":\"300\"}").status()).isEqualTo(200);
            var raised = owner.put(MENU + "/items/" + id, "{\"name\":\"Rich Dish\",\"categoryId\":\"" + cat + "\",\"price\":\"350\",\"dietType\":\"VEG\"}");
            assertThat(raised.status()).isEqualTo(400); // the price would now be above the saved "was" price
            assertThat(raised.<String>json("$.error.fields[0].field")).isEqualTo("originalPrice");
            assertThat(jdbc.queryForObject("select base_price::text from menu_items where id = ?::uuid", String.class, id)).isEqualTo("249.00");

            // Only a site path or an https address is accepted as an image.
            for (String bad : new String[]{"javascript:alert(1)", "http://example.com/a.jpg", "//evil.example/a.jpg", "menu/a.jpg", "data:image/png;base64,AAAA"}) {
                var res = owner.put(MENU + "/items/" + plain, "{\"name\":\"Plain Dish\",\"categoryId\":\"" + cat + "\",\"price\":\"100\",\"dietType\":\"VEG\",\"imageUrl\":\"" + bad + "\"}");
                assertThat(res.status()).as("image " + bad).isEqualTo(400);
                assertThat(res.<List<String>>json("$.error.fields[*].field")).as("image " + bad).contains("imageUrl");
            }
            assertThat(owner.put(MENU + "/items/" + plain, "{\"name\":\"Plain Dish\",\"categoryId\":\"" + cat
                    + "\",\"price\":\"100\",\"dietType\":\"VEG\",\"imageUrl\":\"https://images.example.com/a.jpg\"}").status()).isEqualTo(200);

            // Category image: same rule.
            var catImage = owner.put(MENU + "/categories/" + cat, "{\"name\":\"Starters\",\"imageUrl\":\"/menu/categories/starters.webp\"}");
            assertThat(catImage.status()).as(catImage.body()).isEqualTo(200);
            assertThat(client().get("/api/v1/public/menu/categories").<String>json("$.data[0].imageUrl")).isEqualTo("/menu/categories/starters.webp");
            assertThat(owner.put(MENU + "/categories/" + cat, "{\"name\":\"Starters\"}").<String>json("$.data.imageUrl")).isEqualTo("/menu/categories/starters.webp");
            assertThat(owner.put(MENU + "/categories/" + cat, "{\"name\":\"Starters\",\"imageUrl\":\"javascript:x\"}").status()).isEqualTo(400);
        }

        @Test
        void listIsFilteredSortedAndPagedOnTheServer() {
            ApiClient owner = owner();
            String starters = newCategory(owner, "Starters");
            String drinks = newCategory(owner, "Drinks");
            String samosa = newDish(owner, "Samosa", starters, "40");
            newDish(owner, "Paneer Tikka", starters, "250");
            newDish(owner, "Lassi", drinks, "80");
            String cola = newDish(owner, "Cola 100%", drinks, "60");
            owner.patch(MENU + "/items/" + samosa + "/availability", "{\"available\":false}");
            owner.post(MENU + "/items/" + cola + "/archive", null);

            var all = owner.get(MENU + "/items");
            assertThat(all.<Integer>json("$.data.total")).isEqualTo(3);
            assertThat(all.<List<String>>json("$.data.items[*].name")).containsExactly("Paneer Tikka", "Samosa", "Lassi"); // category order

            assertThat(owner.get(MENU + "/items?category=" + drinks).<List<String>>json("$.data.items[*].name")).containsExactly("Lassi");
            assertThat(owner.get(MENU + "/items?availability=UNAVAILABLE").<List<String>>json("$.data.items[*].name")).containsExactly("Samosa");
            assertThat(owner.get(MENU + "/items?availability=available").<Integer>json("$.data.total")).isEqualTo(2);
            assertThat(owner.get(MENU + "/items?q=PANEER").<List<String>>json("$.data.items[*].name")).containsExactly("Paneer Tikka");
            assertThat(owner.get(MENU + "/items?sort=PRICE_HIGH").<List<String>>json("$.data.items[*].name"))
                    .containsExactly("Paneer Tikka", "Lassi", "Samosa");
            assertThat(owner.get(MENU + "/items?sort=NAME").<List<String>>json("$.data.items[*].name"))
                    .containsExactly("Lassi", "Paneer Tikka", "Samosa");
            assertThat(owner.get(MENU + "/items?archived=true").<List<String>>json("$.data.items[*].name")).containsExactly("Cola 100%");
            // Wildcards typed by staff are searched literally.
            assertThat(search(owner, "%", false).<Integer>json("$.data.total")).isZero();
            assertThat(search(owner, "_", false).<Integer>json("$.data.total")).isZero();
            assertThat(search(owner, "100%", true).<Integer>json("$.data.total")).isEqualTo(1);

            var page2 = owner.get(MENU + "/items?size=2&page=1&sort=NAME");
            assertThat(page2.<Integer>json("$.data.totalPages")).isEqualTo(2);
            assertThat(page2.<List<String>>json("$.data.items[*].name")).containsExactly("Samosa");

            assertThat(owner.get(MENU + "/items?sort=RANDOM").errorCode()).isEqualTo("INVALID_SORT");
            assertThat(owner.get(MENU + "/items?availability=MAYBE").errorCode()).isEqualTo("INVALID_FILTER");
            assertThat(owner.get(MENU + "/items?q=" + "x".repeat(101)).errorCode()).isEqualTo("QUERY_TOO_LONG");
        }

        @Test
        void summaryCountsComeFromTheDatabase() {
            ApiClient owner = owner();
            var empty = owner.get(MENU + "/summary");
            assertThat(empty.<Integer>json("$.data.items")).isZero();
            assertThat(empty.<List<?>>json("$.data.recentlyUpdated")).isEmpty();

            String cat = newCategory(owner, "Starters");
            newCategory(owner, "Empty");
            String a = newDish(owner, "Samosa", cat, "40");
            String b = owner.post(MENU + "/items", dish("Tikka", cat, "250", ",\"featured\":true")).json("$.data.item.id");
            String c = newDish(owner, "Old Dish", cat, "10");
            owner.patch(MENU + "/items/" + a + "/availability", "{\"available\":false}");
            owner.post(MENU + "/items/" + c + "/archive", null);

            var s = owner.get(MENU + "/summary");
            assertThat(s.<Integer>json("$.data.categories")).isEqualTo(2);
            assertThat(s.<Integer>json("$.data.activeCategories")).isEqualTo(2);
            assertThat(s.<Integer>json("$.data.items")).isEqualTo(2);
            assertThat(s.<Integer>json("$.data.availableItems")).isEqualTo(1);
            assertThat(s.<Integer>json("$.data.unavailableItems")).isEqualTo(1);
            assertThat(s.<Integer>json("$.data.featuredItems")).isEqualTo(1);
            assertThat(s.<Integer>json("$.data.archivedItems")).isEqualTo(1);
            assertThat(s.<List<String>>json("$.data.recentlyUpdated[*].id")).containsExactly(a, b);
        }

        @Test
        void portionsAndAddOnsAreAddedChangedAndRetired() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Mains");
            var created = owner.post(MENU + "/items", dish("Thali", cat, "200", ",\"options\":["
                    + "{\"kind\":\"PORTION\",\"name\":\"Regular\",\"price\":\"200\",\"isDefault\":true},"
                    + "{\"kind\":\"PORTION\",\"name\":\"Large\",\"price\":\"320\"},"
                    + "{\"kind\":\"ADD_ON\",\"name\":\"Extra Sauce\",\"price\":\"25.5\"}]"));
            assertThat(created.status()).as(created.body()).isEqualTo(201);
            String id = created.json("$.data.item.id");
            List<Map<String, Object>> options = created.json("$.data.options");
            assertThat(options).extracting(o -> o.get("name")).containsExactly("Regular", "Large", "Extra Sauce");
            assertThat(options).extracting(o -> o.get("price")).containsExactly("200.00", "320.00", "25.50");
            String regular = (String) options.get(0).get("id");
            String large = (String) options.get(1).get("id");

            // Make Large the default, reprice Regular, retire the sauce, add a new add-on with the retired name.
            var updated = owner.put(MENU + "/items/" + id, dish("Thali", cat, "200", ",\"options\":["
                    + "{\"id\":\"" + large + "\",\"kind\":\"PORTION\",\"name\":\"Large\",\"price\":\"330\",\"isDefault\":true},"
                    + "{\"id\":\"" + regular + "\",\"kind\":\"PORTION\",\"name\":\"Regular\",\"price\":\"210\"},"
                    + "{\"kind\":\"ADD_ON\",\"name\":\"Extra Sauce\",\"price\":\"30\",\"available\":false}]"));
            assertThat(updated.status()).as(updated.body()).isEqualTo(200);
            List<Map<String, Object>> after = updated.json("$.data.options");
            assertThat(after).extracting(o -> o.get("name") + " " + o.get("price") + " " + o.get("isDefault"))
                    .containsExactly("Large 330.00 true", "Regular 210.00 false", "Extra Sauce 30.00 false");
            assertThat(updated.<Integer>json("$.data.item.portionCount")).isEqualTo(2);
            // The retired add-on row is kept (archived), not deleted.
            assertThat(jdbc.queryForObject("select count(*) from menu_customizations where archived_at is not null", Long.class)).isEqualTo(1);

            // The website prices from the new values.
            var quote = client().post("/api/v1/cart/quote", "{\"lines\":[{\"menuItemId\":\"" + id + "\",\"portionId\":\"" + large
                    + "\",\"addOnIds\":[],\"quantity\":2}]}");
            assertThat(quote.<String>json("$.data.lines[0].unitPrice")).isEqualTo("330.00");
            assertThat(quote.<String>json("$.data.charges.total")).isEqualTo("660.00");

            // Omitting options leaves them alone.
            owner.put(MENU + "/items/" + id, dish("Thali", cat, "205", ""));
            assertThat(owner.get(MENU + "/items/" + id).<List<?>>json("$.data.options")).hasSize(3);

            // Invalid option sets are refused as a whole.
            assertThat(owner.put(MENU + "/items/" + id, dish("Thali", cat, "200", ",\"options\":["
                    + "{\"kind\":\"PORTION\",\"name\":\"A\",\"price\":\"1\",\"isDefault\":true},"
                    + "{\"kind\":\"PORTION\",\"name\":\"B\",\"price\":\"1\",\"isDefault\":true}]")).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(owner.put(MENU + "/items/" + id, dish("Thali", cat, "200", ",\"options\":["
                    + "{\"kind\":\"ADD_ON\",\"name\":\"A\",\"price\":\"1\"},{\"kind\":\"ADD_ON\",\"name\":\"a\",\"price\":\"2\"}]")).errorCode())
                    .isEqualTo("VALIDATION_FAILED");
            assertThat(owner.put(MENU + "/items/" + id, dish("Thali", cat, "200", ",\"options\":["
                    + "{\"kind\":\"ADD_ON\",\"name\":\"A\",\"price\":\"1\",\"isDefault\":true}]")).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(owner.get(MENU + "/items/" + id).<List<?>>json("$.data.options")).hasSize(3);
        }
    }

    // ================================================================== availability and history

    @Nested
    class AvailabilityAndHistory {

        @Test
        void anUnavailableDishCannotBeQuotedOrCheckedOut() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Drinks");
            String lassi = newDish(owner, "Lassi", cat, "80");
            jdbc.update("update restaurant_settings set accepting_orders = true");
            ApiClient customer = loggedInCustomer("9876543210");

            assertThat(client().post("/api/v1/cart/quote", cartLine(lassi, 1)).<Boolean>json("$.data.checkoutReady")).isTrue();

            var off = owner.patch(MENU + "/items/" + lassi + "/availability", "{\"available\":false}");
            assertThat(off.status()).isEqualTo(200);
            assertThat(off.<Boolean>json("$.data.available")).isFalse();

            // A cart filled before the change cannot get past the server.
            var quote = client().post("/api/v1/cart/quote", cartLine(lassi, 1));
            assertThat(quote.<String>json("$.data.lines[0].issue")).isEqualTo("ITEM_UNAVAILABLE");
            assertThat(quote.<Boolean>json("$.data.checkoutReady")).isFalse();
            var order = customer.post("/api/v1/customers/me/orders",
                    "{\"lines\":[{\"menuItemId\":\"" + lassi + "\",\"addOnIds\":[],\"quantity\":1}],\"customerName\":\"Asha Rao\","
                            + "\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":80.00}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(order.status()).isEqualTo(409);
            assertThat(order.errorCode()).isEqualTo("CART_INVALID");
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isZero();

            // The public menu still lists it, marked unavailable.
            assertThat(client().get("/api/v1/public/menu/items").<Boolean>json("$.data[0].available")).isFalse();

            owner.patch(MENU + "/items/" + lassi + "/availability", "{\"available\":true}");
            assertThat(client().post("/api/v1/cart/quote", cartLine(lassi, 1)).<Boolean>json("$.data.checkoutReady")).isTrue();
        }

        @Test
        void editingArchivingAndRepricingNeverChangePastOrders() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Drinks");
            String lassi = newDish(owner, "Lassi", cat, "80");
            jdbc.update("update restaurant_settings set accepting_orders = true");
            ApiClient customer = loggedInCustomer("9876543210");
            var placed = customer.post("/api/v1/customers/me/orders",
                    "{\"lines\":[{\"menuItemId\":\"" + lassi + "\",\"addOnIds\":[],\"quantity\":2}],\"customerName\":\"Asha Rao\","
                            + "\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":160.00}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(placed.status()).as(placed.body()).isEqualTo(201);
            long number = ((Number) placed.json("$.data.orderNumber")).longValue();
            String before = jdbc.queryForObject("select md5(string_agg(oi::text, '')) from order_items oi", String.class);
            String orderBefore = jdbc.queryForObject("select subtotal_amount::text || '|' || total_amount::text from orders", String.class);

            owner.put(MENU + "/items/" + lassi, dish("Sweet Lassi", cat, "120", ""));
            owner.patch(MENU + "/items/" + lassi + "/availability", "{\"available\":false}");
            owner.post(MENU + "/items/" + lassi + "/archive", null);

            assertThat(jdbc.queryForObject("select md5(string_agg(oi::text, '')) from order_items oi", String.class)).isEqualTo(before);
            assertThat(jdbc.queryForObject("select subtotal_amount::text || '|' || total_amount::text from orders", String.class)).isEqualTo(orderBefore);
            var order = customer.get("/api/v1/customers/me/orders/" + number);
            assertThat(order.<String>json("$.data.items[0].name")).isEqualTo("Lassi");
            assertThat(order.<String>json("$.data.items[0].unitPrice")).isEqualTo("80.00");
            assertThat(order.<String>json("$.data.charges.total")).isEqualTo("160.00");
            assertThat(owner.get(MENU + "/items/" + lassi).<Integer>json("$.data.timesOrdered")).isEqualTo(1);

            // Archived dishes leave the website and cannot be edited until restored; a restored dish comes back switched off.
            assertThat(client().get("/api/v1/public/menu/items").<List<?>>json("$.data")).isEmpty();
            assertThat(owner.put(MENU + "/items/" + lassi, dish("Lassi", cat, "90", "")).errorCode()).isEqualTo("ITEM_ARCHIVED");
            assertThat(owner.patch(MENU + "/items/" + lassi + "/availability", "{\"available\":true}").errorCode()).isEqualTo("ITEM_ARCHIVED");
            var restored = owner.post(MENU + "/items/" + lassi + "/restore", null);
            assertThat(restored.<Boolean>json("$.data.archived")).isFalse();
            assertThat(restored.<Boolean>json("$.data.available")).isFalse();
        }
    }

    // ================================================================== permissions and audit

    @Nested
    class PermissionsAndAudit {

        @Test
        void rolesAreEnforcedOnEveryEndpoint() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Starters");
            String dish = newDish(owner, "Samosa", cat, "40");

            // Manager: the seeded role has menu.view, menu.manage and menu.toggle_availability.
            ApiClient manager = manager();
            assertThat(manager.get(MENU + "/items").status()).isEqualTo(200);
            assertThat(manager.post(MENU + "/categories", category("Drinks")).status()).isEqualTo(201);
            assertThat(manager.patch(MENU + "/items/" + dish + "/availability", "{\"available\":false}").status()).isEqualTo(200);

            // Kitchen staff: nothing.
            ApiClient kitchen = kitchen();
            for (String url : List.of("/summary", "/categories", "/items", "/items/" + dish)) {
                assertThat(kitchen.get(MENU + url).status()).as(url).isEqualTo(403);
            }
            assertThat(kitchen.post(MENU + "/categories", category("X")).status()).isEqualTo(403);
            assertThat(kitchen.post(MENU + "/items", dish("X", cat, "1", "")).status()).isEqualTo(403);
            assertThat(kitchen.put(MENU + "/items/" + dish, dish("X", cat, "1", "")).status()).isEqualTo(403);
            assertThat(kitchen.patch(MENU + "/items/" + dish + "/availability", "{\"available\":true}").status()).isEqualTo(403);
            assertThat(kitchen.post(MENU + "/items/" + dish + "/archive", null).status()).isEqualTo(403);
            assertThat(kitchen.delete(MENU + "/categories/" + cat).status()).isEqualTo(403);

            // Customers and guests cannot reach the admin API at all.
            assertThat(loggedInCustomer("9876543210").get(MENU + "/items").status()).isEqualTo(403);
            assertThat(client().get(MENU + "/items").status()).isEqualTo(401);
            // A state-changing request without the CSRF token is refused.
            assertThat(loggedInStaff("owner@caffino.test", OWNER_PASSWORD).withoutCsrf().post(MENU + "/categories", category("Y")).errorCode())
                    .isEqualTo("CSRF_INVALID");
            assertThat(jdbc.queryForObject("select available from menu_items", Boolean.class)).isFalse(); // only the manager's change happened
        }

        @Test
        void aRoleWithoutMenuManageCanOnlyToggleAvailability() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Starters");
            String dish = newDish(owner, "Samosa", cat, "40");
            // A custom arrangement: kitchen staff are granted only the availability switch.
            jdbc.update("""
                    insert into role_permissions (role_id, permission_id)
                    select r.id, p.id from roles r, permissions p where r.code = 'KITCHEN_STAFF' and p.code in ('menu.view', 'menu.toggle_availability')""");
            try {
                ApiClient kitchen = kitchen();
                assertThat(kitchen.patch(MENU + "/items/" + dish + "/availability", "{\"available\":false}").status()).isEqualTo(200);
                assertThat(kitchen.put(MENU + "/items/" + dish, dish("X", cat, "1", "")).status()).isEqualTo(403);
                assertThat(kitchen.post(MENU + "/items/" + dish + "/archive", null).status()).isEqualTo(403);
            } finally {
                jdbc.update("""
                        delete from role_permissions where role_id = (select id from roles where code = 'KITCHEN_STAFF')
                           and permission_id in (select id from permissions where code in ('menu.view', 'menu.toggle_availability'))""");
            }
        }

        @Test
        void changesAreAudited() {
            ApiClient owner = owner();
            String cat = newCategory(owner, "Starters");
            String dish = newDish(owner, "Samosa", cat, "40");
            owner.put(MENU + "/items/" + dish, dish("Samosa", cat, "45", ""));
            owner.patch(MENU + "/items/" + dish + "/availability", "{\"available\":false}");
            owner.patch(MENU + "/items/" + dish + "/availability", "{\"available\":false}"); // no change, no entry
            owner.post(MENU + "/items/" + dish + "/archive", null);

            assertThat(auditRows("menu.category_created")).hasSize(1);
            assertThat(auditRows("menu.item_created")).hasSize(1);
            var updated = auditRows("menu.item_updated");
            assertThat(updated).hasSize(1);
            assertThat(updated.getFirst().get("before_state").toString()).contains("\"price\": \"40.00\"");
            assertThat(updated.getFirst().get("after_state").toString()).contains("\"price\": \"45.00\"");
            assertThat(updated.getFirst().get("actor_type")).isEqualTo("STAFF");
            assertThat(auditRows("menu.item_availability_changed")).hasSize(1);
            assertThat(auditRows("menu.item_archived")).hasSize(1);
        }
    }
}
