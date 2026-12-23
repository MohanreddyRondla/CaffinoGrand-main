package in.caffinogrand.api.web;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Public website APIs: menu, restaurant information and published reviews. */
class PublicApiTest extends WebIntegrationTest {

    @AfterEach
    void cleanMenu() {
        jdbc.execute("TRUNCATE food_categories, menu_items, menu_customizations, reviews, orders CASCADE");
        jdbc.update("update restaurant_settings set phone_e164 = null, address_line1 = null");
    }

    private void seedMenu() {
        jdbc.update("""
                insert into food_categories (id, name, slug, sort_order, active) values
                 ('00000000-0000-0000-0000-00000000c001', 'Starters', 'starters', 1, true),
                 ('00000000-0000-0000-0000-00000000c002', 'Biryani', 'biryani', 2, true),
                 ('00000000-0000-0000-0000-00000000c003', 'Hidden', 'hidden', 3, false)""");
        jdbc.update("""
                insert into menu_items (id, category_id, name, slug, description, diet_type, base_price, available, featured, sort_order, archived_at) values
                 ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000c001', 'Paneer Tikka', 'paneer-tikka', 'Smoky cottage cheese', 'VEG', 249.00, true, true, 1, null),
                 ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-00000000c001', 'Chicken 65', 'chicken-65', 'Spicy fried chicken', 'NON_VEG', 279.50, false, false, 2, null),
                 ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-00000000c002', 'Veg Biryani', 'veg-biryani', null, 'VEG', 199.00, true, false, 1, null),
                 ('00000000-0000-0000-0000-00000000a004', '00000000-0000-0000-0000-00000000c001', 'Old Dish', 'old-dish', null, 'VEG', 99.00, true, false, 3, now()),
                 ('00000000-0000-0000-0000-00000000a005', '00000000-0000-0000-0000-00000000c003', 'Secret', 'secret', null, 'VEG', 99.00, true, false, 1, null)""");
        jdbc.update("""
                insert into menu_customizations (menu_item_id, kind, name, price_amount, is_default, sort_order) values
                 ('00000000-0000-0000-0000-00000000a001', 'PORTION', 'Half', 249.00, true, 1),
                 ('00000000-0000-0000-0000-00000000a001', 'PORTION', 'Full', 449.00, false, 2),
                 ('00000000-0000-0000-0000-00000000a001', 'ADD_ON', 'Extra mint chutney', 20.00, false, 1)""");
    }

    @Test
    void menuIsEmptyUntilTheOwnerAddsItems() {
        ApiClient c = client();
        assertThat(c.get("/api/v1/public/menu/categories").<List<?>>json("$.data")).isEmpty();
        assertThat(c.get("/api/v1/public/menu/items").<List<?>>json("$.data")).isEmpty();
        assertThat(c.get("/api/v1/public/menu/items/anything").status()).isEqualTo(404);
    }

    @Test
    void listsOnlyActiveCategoriesAndNonArchivedItemsWithStringPrices() {
        seedMenu();
        ApiClient c = client();
        var cats = c.get("/api/v1/public/menu/categories");
        assertThat(cats.<List<String>>json("$.data[*].slug")).containsExactly("starters", "biryani");
        assertThat(cats.<List<Integer>>json("$.data[*].itemCount")).containsExactly(2, 1);

        var items = c.get("/api/v1/public/menu/items");
        assertThat(items.<List<String>>json("$.data[*].slug")).containsExactly("paneer-tikka", "chicken-65", "veg-biryani");
        assertThat(items.<String>json("$.data[1].price")).isEqualTo("279.50");
        assertThat(items.<Boolean>json("$.data[1].available")).isFalse();
        assertThat(c.get("/api/v1/public/menu/items/old-dish").status()).isEqualTo(404);
        assertThat(c.get("/api/v1/public/menu/items/secret").status()).isEqualTo(404);
        assertThat(c.get("/api/v1/public/menu/items?category=hidden").status()).isEqualTo(404);
    }

    @Test
    void filtersAndSorts() {
        seedMenu();
        ApiClient c = client();
        assertThat(c.get("/api/v1/public/menu/items?category=biryani").<List<String>>json("$.data[*].slug")).containsExactly("veg-biryani");
        assertThat(c.get("/api/v1/public/menu/items?q=SPICY").<List<String>>json("$.data[*].slug")).containsExactly("chicken-65");
        assertThat(c.get("/api/v1/public/menu/items?diet=non_veg").<List<String>>json("$.data[*].slug")).containsExactly("chicken-65");
        assertThat(c.get("/api/v1/public/menu/items?availableOnly=true").<List<String>>json("$.data[*].slug")).doesNotContain("chicken-65");
        assertThat(c.get("/api/v1/public/menu/items?featured=true").<List<String>>json("$.data[*].slug")).containsExactly("paneer-tikka");
        assertThat(c.get("/api/v1/public/menu/items?sort=PRICE_LOW").<List<String>>json("$.data[*].slug"))
                .containsExactly("veg-biryani", "paneer-tikka", "chicken-65");
        assertThat(c.get("/api/v1/public/menu/items?diet=FISH").errorCode()).isEqualTo("INVALID_DIET");
        assertThat(c.get("/api/v1/public/menu/items?sort=RANDOM").errorCode()).isEqualTo("INVALID_SORT");
    }

    @Test
    void itemDetailIncludesPortionsAddOnsAndRelatedItems() {
        seedMenu();
        var res = client().get("/api/v1/public/menu/items/paneer-tikka");
        assertThat(res.status()).isEqualTo(200);
        assertThat(res.<String>json("$.data.item.name")).isEqualTo("Paneer Tikka");
        assertThat(res.<List<String>>json("$.data.portions[*].name")).containsExactly("Half", "Full");
        assertThat(res.<Boolean>json("$.data.portions[0].isDefault")).isTrue();
        assertThat(res.<String>json("$.data.portions[1].price")).isEqualTo("449.00");
        assertThat(res.<List<String>>json("$.data.addOns[*].name")).containsExactly("Extra mint chutney");
        assertThat(res.<List<String>>json("$.data.related[*].slug")).containsExactly("chicken-65"); // archived excluded
    }

    @Test
    void restaurantInfoShowsOnlyConfirmedFacts() {
        var res = client().get("/api/v1/public/restaurant");
        assertThat(res.<String>json("$.data.name")).isEqualTo("Caffino Grand");
        assertThat(res.<String>json("$.data.address.city")).isEqualTo("Karimnagar");
        assertThat(res.<Object>json("$.data.phone")).isNull();
        assertThat(res.<Object>json("$.data.whatsapp")).isNull();
        assertThat(res.<Object>json("$.data.address.line1")).isNull();
        assertThat(res.<List<?>>json("$.data.openingHours")).isEmpty();
        assertThat(res.<Boolean>json("$.data.ordering.acceptingOrders")).isFalse();
        assertThat(res.<Boolean>json("$.data.ordering.delivery")).isFalse();
        assertThat(res.<Object>json("$.data.policies.refund")).isNull();

        jdbc.update("update restaurant_settings set phone_e164 = '+919000000000'");
        assertThat(client().get("/api/v1/public/restaurant").<String>json("$.data.phone")).isEqualTo("+919000000000");
    }

    @Test
    void onlyPublishedReviewsAreShownWithShortAuthorNames() {
        loggedInCustomer("9876543210");
        jdbc.update("update customers set full_name = 'Asha Reddy'");
        jdbc.update("""
                insert into reviews (customer_id, rating, comment, status, published_at)
                select id, 5, 'Lovely biryani', 'PUBLISHED', now() from customers union all
                select id, 2, 'Pending review', 'PENDING', null from customers union all
                select id, 1, 'Hidden review', 'HIDDEN', null from customers""");
        var res = client().get("/api/v1/public/reviews");
        List<Map<String, Object>> data = res.json("$.data");
        assertThat(data).singleElement().satisfies(r -> {
            assertThat(r.get("comment")).isEqualTo("Lovely biryani");
            assertThat(r.get("author")).isEqualTo("Asha R.");
        });
    }
}
