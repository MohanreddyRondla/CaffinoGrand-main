package in.caffinogrand.api.web;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Coupons end to end through the real HTTP stack: the admin creates them, the cart quote and the checkout
 * price them with the same rules, redemptions are counted, limits hold under concurrency, and nothing
 * admin-only reaches a customer.
 */
class CouponApiTest extends WebIntegrationTest {

    private static final String ADMIN = "/api/v1/admin/coupons";
    private static final String QUOTE = "/api/v1/cart/quote";
    private static final String OFFERS = "/api/v1/cart/offers";

    UUID drinks, mains, lassi, thali, biryani, cake;

    @BeforeEach
    void seedMenuAndOpenOrdering() {
        drinks = jdbc.queryForObject("insert into food_categories (name, slug, sort_order) values ('Test Drinks', 'test-drinks', 1) returning id", UUID.class);
        mains = jdbc.queryForObject("insert into food_categories (name, slug, sort_order) values ('Test Mains', 'test-mains', 2) returning id", UUID.class);
        lassi = item(drinks, "Test Lassi", "test-lassi", "80.00");
        thali = item(mains, "Test Thali", "test-thali", "200.00");
        biryani = item(mains, "Test Biryani", "test-biryani", "250.00");
        cake = item(drinks, "Test Cake", "test-cake", "120.00");
        // The cake already shows a reduced price (was 150).
        jdbc.update("update menu_items set original_price = 150.00 where id = ?", cake);
        jdbc.update("update restaurant_settings set accepting_orders = true");
    }

    @AfterEach
    void clean() {
        jdbc.execute("TRUNCATE payment_transactions, payments, coupon_redemptions, orders, coupons, menu_items, food_categories, business_hours CASCADE");
        jdbc.update("update restaurant_settings set accepting_orders = false");
    }

    // ------------------------------------------------------------------ helpers

    private UUID item(UUID category, String name, String slug, String price) {
        return jdbc.queryForObject("""
                insert into menu_items (category_id, name, slug, diet_type, base_price, available)
                values (?, ?, ?, 'VEG', ?::numeric, true) returning id""", UUID.class, category, name, slug, price);
    }

    private ApiClient owner() {
        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        return loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
    }

    /** A coupon request: sensible defaults, then the given fields. */
    private static String coupon(String code, Object... fields) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("discountType", "PERCENT");
        m.put("discountValue", 10);
        m.put("fulfilmentScope", "BOTH");
        m.put("active", true);
        m.put("listed", false);
        for (int i = 0; i < fields.length; i += 2) m.put((String) fields[i], fields[i + 1]);
        return m.entrySet().stream().map(e -> "\"" + e.getKey() + "\":" + json(e.getValue())).collect(Collectors.joining(",", "{", "}"));
    }

    private static String json(Object v) {
        if (v == null) return "null";
        if (v instanceof Number || v instanceof Boolean) return v.toString();
        if (v instanceof List<?> l) return l.stream().map(CouponApiTest::json).collect(Collectors.joining(",", "[", "]"));
        return "\"" + v + "\"";
    }

    private String create(ApiClient staff, String body) {
        var res = staff.post(ADMIN, body);
        assertThat(res.status()).as(res.body()).isEqualTo(201);
        return res.json("$.data.id");
    }

    private static String line(UUID item, int qty) {
        return "{\"menuItemId\":\"" + item + "\",\"addOnIds\":[],\"quantity\":" + qty + "}";
    }

    private static String cart(String... lines) {
        return "[" + String.join(",", lines) + "]";
    }

    private static ApiClient.Response quote(ApiClient c, String lines, String code) {
        return c.post(QUOTE, "{\"lines\":" + lines + (code == null ? "" : ",\"couponCode\":\"" + code + "\"") + "}");
    }

    private static ApiClient.Response place(ApiClient c, String lines, String code, String total) {
        return place(c, lines, code, total, "SELF_PICKUP");
    }

    private static ApiClient.Response place(ApiClient c, String lines, String code, String total, String fulfilment) {
        String body = "{\"lines\":" + lines + ",\"customerName\":\"Asha Rao\",\"fulfilmentType\":\"" + fulfilment
                + "\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":" + total
                + (code == null ? "" : ",\"couponCode\":\"" + code + "\"") + "}";
        return c.post("/api/v1/customers/me/orders", body, Map.of("Idempotency-Key", UUID.randomUUID().toString()));
    }

    private static String discount(ApiClient.Response quote) {
        return quote.json("$.data.charges.discountAmount");
    }

    private static String couponError(ApiClient.Response quote) {
        return quote.json("$.data.couponErrorCode");
    }

    // ------------------------------------------------------------------ admin

    @Nested
    class AdminManagement {

        @Test
        void aCouponIsCreatedStoredInCapitalsListedAndAudited() {
            ApiClient o = owner();
            var res = o.post(ADMIN, coupon("welcome10", "name", "Welcome offer", "description", "10% off your order",
                    "internalNotes", "Launch campaign", "maxDiscountAmount", 150, "minOrderAmount", 300, "usageLimitTotal", 100));
            assertThat(res.status()).as(res.body()).isEqualTo(201);
            assertThat(res.<String>json("$.data.code")).isEqualTo("WELCOME10");
            assertThat(res.<String>json("$.data.status")).isEqualTo("ACTIVE");
            assertThat(res.<String>json("$.data.headline")).isEqualTo("10% off, up to ₹150");

            Map<String, Object> row = jdbc.queryForMap("select * from coupons");
            assertThat(row.get("code").toString()).isEqualTo("WELCOME10");
            assertThat(row.get("max_discount_amount")).isEqualTo(new BigDecimal("150.00"));
            assertThat(row.get("min_order_amount")).isEqualTo(new BigDecimal("300.00"));
            assertThat(row.get("usage_limit_total")).isEqualTo(100);
            assertThat(row.get("created_by")).isNotNull();

            var list = o.get(ADMIN);
            assertThat(list.<Integer>json("$.data.summary.total")).isEqualTo(1);
            assertThat(list.<Integer>json("$.data.summary.active")).isEqualTo(1);
            assertThat(list.<String>json("$.data.coupons[0].internalNotes")).isEqualTo("Launch campaign");
            assertThat(auditRows("coupon.created")).hasSize(1);
        }

        @Test
        void theSameCodeCannotBeCreatedTwiceInAnyCase() {
            ApiClient o = owner();
            create(o, coupon("SAVE100", "discountType", "FLAT", "discountValue", 100));
            var again = o.post(ADMIN, coupon("save100"));
            assertThat(again.errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(again.<String>json("$.error.fields[0].field")).isEqualTo("code");
            assertThat(jdbc.queryForObject("select count(*) from coupons", Long.class)).isEqualTo(1);
        }

        @Test
        void badRulesAreRefused() {
            ApiClient o = owner();
            assertThat(o.post(ADMIN, coupon("A B")).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(o.post(ADMIN, coupon("OVER", "discountValue", 120)).<String>json("$.error.fields[0].field")).isEqualTo("discountValue");
            Instant now = clock.instant();
            assertThat(o.post(ADMIN, coupon("DATES", "validFrom", now.plusSeconds(3600).toString(), "validUntil", now.toString()))
                    .<String>json("$.error.fields[0].field")).isEqualTo("validUntil");
            assertThat(o.post(ADMIN, coupon("RANGE", "minOrderAmount", 500, "maxOrderAmount", 300))
                    .<String>json("$.error.fields[0].field")).isEqualTo("maxOrderAmount");
            assertThat(o.post(ADMIN, coupon("BOTHWAYS", "includeItemIds", List.of(thali), "excludeItemIds", List.of(thali)))
                    .errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(o.post(ADMIN, coupon("GONE", "includeItemIds", List.of(UUID.randomUUID()))).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(jdbc.queryForObject("select count(*) from coupons", Long.class)).isZero();
        }

        @Test
        void statusIsWorkedOutFromDatesSwitchAndUsageAndCanBeFiltered() {
            ApiClient o = owner();
            Instant now = clock.instant();
            create(o, coupon("LIVE"));
            create(o, coupon("LATER", "validFrom", now.plus(Duration.ofHours(2)).toString()));
            create(o, coupon("OVER", "validFrom", now.minus(Duration.ofDays(5)).toString(), "validUntil", now.minus(Duration.ofDays(1)).toString()));
            create(o, coupon("OFF", "active", false));

            var list = o.get(ADMIN);
            assertThat(list.<Integer>json("$.data.summary.total")).isEqualTo(4);
            assertThat(list.<Integer>json("$.data.summary.active")).isEqualTo(1);
            assertThat(list.<Integer>json("$.data.summary.scheduled")).isEqualTo(1);
            assertThat(list.<Integer>json("$.data.summary.expired")).isEqualTo(1);
            assertThat(list.<Integer>json("$.data.summary.disabled")).isEqualTo(1);
            assertThat(o.get(ADMIN + "?status=SCHEDULED").<List<String>>json("$.data.coupons[*].code")).containsExactly("LATER");
            assertThat(o.get(ADMIN + "?status=EXPIRED").<List<String>>json("$.data.coupons[*].code")).containsExactly("OVER");
            assertThat(o.get(ADMIN + "?q=la").<List<String>>json("$.data.coupons[*].code")).containsExactly("LATER");

            // A scheduled coupon starts on its own when its time comes.
            clock.advance(Duration.ofHours(3));
            assertThat(o.get(ADMIN + "?status=ACTIVE").<List<String>>json("$.data.coupons[*].code")).containsExactlyInAnyOrder("LIVE", "LATER");
        }

        @Test
        void onlyStaffWithTheCouponPermissionCanManageCoupons() {
            createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
            ApiClient kitchen = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
            assertThat(kitchen.get(ADMIN).status()).isEqualTo(403);
            assertThat(kitchen.post(ADMIN, coupon("NOPE")).status()).isEqualTo(403);
            ApiClient customer = loggedInCustomer("9876543210");
            assertThat(customer.get(ADMIN).status()).isEqualTo(403);
            assertThat(customer.post(ADMIN, coupon("NOPE")).status()).isEqualTo(403);
            assertThat(client().get(ADMIN).status()).isEqualTo(401);

            createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
            assertThat(loggedInStaff("manager@caffino.test", MANAGER_PASSWORD).post(ADMIN, coupon("MGR")).status()).isEqualTo(201);
            assertThat(jdbc.queryForList("select code::text from coupons", String.class)).containsExactly("MGR");
        }

        @Test
        void aCouponCanBeEditedDisabledAndDeletedOnlyWhileUnused() {
            ApiClient o = owner();
            String id = create(o, coupon("EDITME"));
            var edited = o.put(ADMIN + "/" + id, coupon("EDITED", "discountType", "FLAT", "discountValue", 40, "maxDiscountAmount", 10));
            assertThat(edited.status()).as(edited.body()).isEqualTo(200);
            assertThat(edited.<String>json("$.data.code")).isEqualTo("EDITED");
            // A cap means nothing on a fixed amount, so it is not kept.
            assertThat(edited.<String>json("$.data.maxDiscountAmount")).isNull();

            ApiClient c = loggedInCustomer("9876543210");
            assertThat(discount(quote(c, cart(line(thali, 1)), "EDITED"))).isEqualTo("40.00");
            assertThat(o.post(ADMIN + "/" + id + "/status", "{\"active\":false}").<String>json("$.data.status")).isEqualTo("DISABLED");
            assertThat(couponError(quote(c, cart(line(thali, 1)), "EDITED"))).isEqualTo("COUPON_DISABLED");
            assertThat(o.post(ADMIN + "/" + id + "/status", "{\"active\":true}").<String>json("$.data.status")).isEqualTo("ACTIVE");

            assertThat(place(c, cart(line(thali, 1)), "EDITED", "160.00").status()).isEqualTo(201);
            var del = o.delete(ADMIN + "/" + id);
            assertThat(del.status()).isEqualTo(409);
            assertThat(del.errorCode()).isEqualTo("COUPON_HAS_HISTORY");
            assertThat(o.put(ADMIN + "/" + id, coupon("RENAMED", "discountType", "FLAT", "discountValue", 40))
                    .<String>json("$.error.fields[0].field")).isEqualTo("code");
            assertThat(jdbc.queryForObject("select coupon_code from orders", String.class)).isEqualTo("EDITED");

            String unused = create(o, coupon("UNUSED"));
            assertThat(o.delete(ADMIN + "/" + unused).status()).isEqualTo(200);
            assertThat(jdbc.queryForList("select code::text from coupons", String.class)).containsExactly("EDITED");
            assertThat(auditRows("coupon.deleted")).hasSize(1);
        }
    }

    // ------------------------------------------------------------------ rules

    @Nested
    class DiscountRules {

        @Test
        void aPercentageIsTakenOffAndCappedAtItsMaximum() {
            ApiClient o = owner();
            create(o, coupon("WELCOME10", "maxDiscountAmount", 150, "minOrderAmount", 300));
            ApiClient c = loggedInCustomer("9876543210");
            // 2 × 250 = 500; 10% = 50; payable 450
            var q = quote(c, cart(line(biryani, 2)), "welcome10");
            assertThat(discount(q)).isEqualTo("50.00");
            assertThat(q.<String>json("$.data.charges.subtotal")).isEqualTo("500.00");
            assertThat(q.<String>json("$.data.charges.total")).isEqualTo("450.00");
            assertThat(q.<String>json("$.data.coupon.code")).isEqualTo("WELCOME10");
            assertThat(q.<String>json("$.data.coupon.headline")).isEqualTo("10% off, up to ₹150");
            // 8 × 250 = 2000; 10% = 200, capped at 150
            assertThat(discount(quote(c, cart(line(biryani, 8)), "WELCOME10"))).isEqualTo("150.00");
            // Dish prices themselves are untouched.
            assertThat(q.<String>json("$.data.lines[0].unitPrice")).isEqualTo("250.00");
        }

        @Test
        void aFixedAmountNeverExceedsTheOrderAndTheTotalNeverGoesNegative() {
            create(owner(), coupon("SAVE100", "discountType", "FLAT", "discountValue", 100));
            ApiClient c = loggedInCustomer("9876543210");
            var big = quote(c, cart(line(biryani, 4)), "SAVE100");
            assertThat(discount(big)).isEqualTo("100.00");
            assertThat(big.<String>json("$.data.charges.total")).isEqualTo("900.00");
            var small = quote(c, cart(line(lassi, 1)), "SAVE100");
            assertThat(discount(small)).isEqualTo("80.00");
            assertThat(small.<String>json("$.data.charges.total")).isEqualTo("0.00");
        }

        @Test
        void removingTheCouponRestoresTheOriginalTotal() {
            create(owner(), coupon("TEN"));
            ApiClient c = loggedInCustomer("9876543210");
            assertThat(quote(c, cart(line(biryani, 2)), "TEN").<String>json("$.data.charges.total")).isEqualTo("450.00");
            var plain = quote(c, cart(line(biryani, 2)), null);
            assertThat(plain.<String>json("$.data.charges.total")).isEqualTo("500.00");
            assertThat(plain.<Object>json("$.data.coupon")).isNull();
        }

        @Test
        void everyReasonACouponCannotBeUsedHasItsOwnCode() {
            ApiClient o = owner();
            Instant now = clock.instant();
            create(o, coupon("EXPIRED1", "validUntil", now.minusSeconds(60).toString()));
            create(o, coupon("SOON", "validFrom", now.plus(Duration.ofHours(2)).toString()));
            create(o, coupon("OFF", "active", false));
            create(o, coupon("MIN300", "minOrderAmount", 300));
            create(o, coupon("MAX300", "maxOrderAmount", 300));
            ApiClient c = loggedInCustomer("9876543210");
            String small = cart(line(lassi, 1)), large = cart(line(biryani, 2));

            assertThat(couponError(quote(c, small, "NOSUCH"))).isEqualTo("COUPON_INVALID");
            assertThat(couponError(quote(c, small, "bad code!"))).isEqualTo("COUPON_INVALID");
            assertThat(couponError(quote(c, small, "EXPIRED1"))).isEqualTo("COUPON_EXPIRED");
            assertThat(couponError(quote(c, small, "SOON"))).isEqualTo("COUPON_NOT_STARTED");
            assertThat(couponError(quote(c, small, "OFF"))).isEqualTo("COUPON_DISABLED");
            assertThat(couponError(quote(c, small, "MIN300"))).isEqualTo("COUPON_MIN_ORDER");
            assertThat(quote(c, small, "MIN300").<String>json("$.data.couponError")).isEqualTo("Add items worth ₹300 or more to use this coupon.");
            assertThat(couponError(quote(c, large, "MAX300"))).isEqualTo("COUPON_MAX_ORDER");
            assertThat(couponError(quote(client(), small, "MIN300"))).isEqualTo("COUPON_LOGIN_REQUIRED");
            // A rejected coupon takes nothing off and blocks checkout until it is removed.
            var rejected = quote(c, small, "EXPIRED1");
            assertThat(discount(rejected)).isEqualTo("0.00");
            assertThat(rejected.<Boolean>json("$.data.checkoutReady")).isFalse();
            assertThat(place(c, small, "EXPIRED1", "80.00").errorCode()).isEqualTo("COUPON_EXPIRED");
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isZero();

            // The scheduled one starts by itself.
            clock.advance(Duration.ofHours(3));
            assertThat(discount(quote(c, small, "SOON"))).isEqualTo("8.00");
        }

        @Test
        void aCouponForSomeCategoriesOrDishesDiscountsOnlyThose() {
            ApiClient o = owner();
            create(o, coupon("MAINS10", "includeCategoryIds", List.of(mains)));
            create(o, coupon("THALI50", "discountType", "FLAT", "discountValue", 50, "includeItemIds", List.of(thali)));
            create(o, coupon("NOTBIRYANI", "excludeItemIds", List.of(biryani)));
            create(o, coupon("NODRINKS", "excludeCategoryIds", List.of(drinks)));
            create(o, coupon("FULLPRICE", "excludeDiscountedItems", true));
            create(o, coupon("THREEUP", "minItemQuantity", 3, "includeCategoryIds", List.of(mains)));
            ApiClient c = loggedInCustomer("9876543210");
            // lassi 80 + thali 200 + biryani 250 = 530
            String mixed = cart(line(lassi, 1), line(thali, 1), line(biryani, 1));

            assertThat(discount(quote(c, mixed, "MAINS10"))).isEqualTo("45.00");      // 10% of 450
            assertThat(discount(quote(c, mixed, "THALI50"))).isEqualTo("50.00");
            assertThat(discount(quote(c, mixed, "NOTBIRYANI"))).isEqualTo("28.00");   // 10% of 280
            assertThat(discount(quote(c, mixed, "NODRINKS"))).isEqualTo("45.00");
            assertThat(couponError(quote(c, cart(line(lassi, 2)), "MAINS10"))).isEqualTo("COUPON_NOT_APPLICABLE");
            // A fixed amount is limited to the eligible dishes, not the whole cart: thali 200 only.
            assertThat(discount(quote(c, cart(line(lassi, 5), line(thali, 1)), "THALI50"))).isEqualTo("50.00");
            // The cake already shows a reduced price, so it is left out: 10% of the lassi only.
            assertThat(discount(quote(c, cart(line(cake, 1), line(lassi, 1)), "FULLPRICE"))).isEqualTo("8.00");
            assertThat(couponError(quote(c, cart(line(cake, 1)), "FULLPRICE"))).isEqualTo("COUPON_NOT_APPLICABLE");
            // Minimum quantity counts eligible dishes only: the lassi does not count.
            assertThat(couponError(quote(c, cart(line(lassi, 5), line(thali, 2)), "THREEUP"))).isEqualTo("COUPON_MIN_QUANTITY");
            assertThat(discount(quote(c, cart(line(thali, 2), line(biryani, 1)), "THREEUP"))).isEqualTo("65.00");
        }

        @Test
        void aPickupSpecificCouponWorksOnlyForThatPickupMethod() {
            create(owner(), coupon("DRIVEIN10", "fulfilmentScope", "DRIVE_IN"));
            create(owner2(), coupon("SELF10", "fulfilmentScope", "SELF_PICKUP"));
            ApiClient c = loggedInCustomer("9876543210");
            String lines = cart(line(biryani, 2));
            // Before a pickup method is chosen the coupon is shown as applied; the method is checked once known.
            assertThat(discount(quote(c, lines, "DRIVEIN10"))).isEqualTo("50.00");
            var self = c.post(QUOTE, "{\"lines\":" + lines + ",\"couponCode\":\"DRIVEIN10\",\"fulfilmentType\":\"SELF_PICKUP\"}");
            assertThat(couponError(self)).isEqualTo("COUPON_PICKUP_METHOD");
            var drive = c.post(QUOTE, "{\"lines\":" + lines + ",\"couponCode\":\"DRIVEIN10\",\"fulfilmentType\":\"DRIVE_IN\"}");
            assertThat(discount(drive)).isEqualTo("50.00");

            assertThat(place(c, lines, "DRIVEIN10", "450.00", "SELF_PICKUP").errorCode()).isEqualTo("COUPON_PICKUP_METHOD");
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isZero();
            assertThat(place(c, lines, "SELF10", "450.00", "SELF_PICKUP").status()).isEqualTo(201);
        }

        private ApiClient owner2() {
            return loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
        }
    }

    // ------------------------------------------------------------------ checkout and usage

    @Nested
    class CheckoutAndUsage {

        @Test
        void theOrderCarriesTheServerCalculatedDiscountAndOneRedemption() {
            ApiClient o = owner();
            String id = create(o, coupon("WELCOME10", "maxDiscountAmount", 150, "minOrderAmount", 300, "usageLimitTotal", 100));
            ApiClient c = loggedInCustomer("9876543210");
            String lines = cart(line(biryani, 2));

            // The browser's idea of the total is never used: a wrong one is refused, not honoured.
            assertThat(place(c, lines, "WELCOME10", "400.00").errorCode()).isEqualTo("PRICE_CHANGED");
            var res = place(c, lines, "welcome10", "450.00");
            assertThat(res.status()).as(res.body()).isEqualTo(201);

            Map<String, Object> order = jdbc.queryForMap("select * from orders");
            assertThat(order.get("subtotal_amount")).isEqualTo(new BigDecimal("500.00"));
            assertThat(order.get("discount_amount")).isEqualTo(new BigDecimal("50.00"));
            assertThat(order.get("total_amount")).isEqualTo(new BigDecimal("450.00"));
            assertThat(order.get("coupon_code")).isEqualTo("WELCOME10");
            Map<String, Object> red = jdbc.queryForMap("select * from coupon_redemptions");
            assertThat(red.get("order_id")).isEqualTo(order.get("id"));
            assertThat(red.get("discount_amount")).isEqualTo(new BigDecimal("50.00"));
            assertThat(red.get("order_subtotal")).isEqualTo(new BigDecimal("500.00"));
            assertThat(red.get("customer_phone")).isEqualTo("+919876543210");
            assertThat(red.get("status")).isEqualTo("APPLIED");
            // Line prices are the menu prices: the discount is on the order, not on the dishes.
            assertThat(jdbc.queryForObject("select unit_price from order_items", BigDecimal.class)).isEqualTo(new BigDecimal("250.00"));

            var list = o.get(ADMIN);
            assertThat(list.<Integer>json("$.data.coupons[0].redemptions")).isEqualTo(1);
            assertThat(list.<String>json("$.data.summary.discountGiven")).isEqualTo("50.00");
            var detail = o.get(ADMIN + "/" + id);
            assertThat(detail.<Integer>json("$.data.analytics.redemptions")).isEqualTo(1);
            assertThat(detail.<Integer>json("$.data.analytics.uniqueCustomers")).isEqualTo(1);
            assertThat(detail.<String>json("$.data.analytics.orderValue")).isEqualTo("450.00");
            assertThat(detail.<String>json("$.data.analytics.discountGiven")).isEqualTo("50.00");
            assertThat(detail.<String>json("$.data.analytics.averageOrderValue")).isEqualTo("450.00");
            assertThat(detail.<String>json("$.data.redemptions[0].customerName")).isEqualTo("Asha Rao");
            assertThat(detail.<String>json("$.data.redemptions[0].discountAmount")).isEqualTo("50.00");
            assertThat(detail.<String>json("$.data.redemptions[0].status")).isEqualTo("APPLIED");
            // A date range that ends before the redemption shows nothing.
            var before = o.get(ADMIN + "/" + id + "?to=" + clock.instant().minus(Duration.ofDays(1)));
            assertThat(before.<Integer>json("$.data.analytics.redemptions")).isZero();
            assertThat(before.<List<Object>>json("$.data.redemptions")).isEmpty();
        }

        @Test
        void theTotalLimitAndTheLimitPerCustomerAreEnforced() {
            ApiClient o = owner();
            create(o, coupon("ONCEEACH", "usageLimitPerCustomer", 1));
            create(o, coupon("FIRSTONLY", "usageLimitTotal", 1));
            ApiClient asha = loggedInCustomer("9876543210"), ravi = loggedInCustomer("9876543211");
            String lines = cart(line(biryani, 2));

            assertThat(place(asha, lines, "ONCEEACH", "450.00").status()).isEqualTo(201);
            assertThat(couponError(quote(asha, lines, "ONCEEACH"))).isEqualTo("COUPON_ALREADY_USED");
            assertThat(place(asha, lines, "ONCEEACH", "450.00").errorCode()).isEqualTo("COUPON_ALREADY_USED");
            assertThat(place(ravi, lines, "ONCEEACH", "450.00").status()).isEqualTo(201);

            assertThat(place(asha, lines, "FIRSTONLY", "450.00").status()).isEqualTo(201);
            assertThat(couponError(quote(ravi, lines, "FIRSTONLY"))).isEqualTo("COUPON_LIMIT_REACHED");
            assertThat(place(ravi, lines, "FIRSTONLY", "450.00").errorCode()).isEqualTo("COUPON_LIMIT_REACHED");
            assertThat(o.get(ADMIN + "?status=EXHAUSTED").<List<String>>json("$.data.coupons[*].code")).containsExactly("FIRSTONLY");
            assertThat(jdbc.queryForObject("select count(*) from coupon_redemptions", Long.class)).isEqualTo(3);
            // One order never gets two redemption records.
            assertThat(jdbc.queryForObject("select count(distinct order_id) from coupon_redemptions", Long.class)).isEqualTo(3);
        }

        @Test
        void aCancelledOrderGivesItsCouponUseBack() {
            ApiClient o = owner();
            String id = create(o, coupon("FIRSTONLY", "usageLimitTotal", 1));
            ApiClient asha = loggedInCustomer("9876543210"), ravi = loggedInCustomer("9876543211");
            String lines = cart(line(biryani, 2));
            var placed = place(asha, lines, "FIRSTONLY", "450.00");
            assertThat(placed.status()).isEqualTo(201);
            long n = ((Number) placed.json("$.data.orderNumber")).longValue();
            assertThat(asha.post("/api/v1/customers/me/orders/" + n + "/cancel", "{\"reason\":\"Changed my mind\"}").status()).isEqualTo(200);

            var detail = o.get(ADMIN + "/" + id);
            assertThat(detail.<Integer>json("$.data.analytics.redemptions")).isZero();
            assertThat(detail.<Integer>json("$.data.analytics.reversed")).isEqualTo(1);
            assertThat(detail.<String>json("$.data.redemptions[0].status")).isEqualTo("REVERSED");
            assertThat(detail.<String>json("$.data.coupon.status")).isEqualTo("ACTIVE");
            assertThat(place(ravi, lines, "FIRSTONLY", "450.00").status()).isEqualTo(201);
        }

        @Test
        void twoCheckoutsAtTheSameMomentCannotBothTakeTheLastUse() throws Exception {
            create(owner(), coupon("LASTONE", "usageLimitTotal", 1));
            ApiClient asha = loggedInCustomer("9876543210"), ravi = loggedInCustomer("9876543211");
            String lines = cart(line(biryani, 2));
            CountDownLatch go = new CountDownLatch(1);
            var a = CompletableFuture.supplyAsync(() -> { await(go); return place(asha, lines, "LASTONE", "450.00"); });
            var b = CompletableFuture.supplyAsync(() -> { await(go); return place(ravi, lines, "LASTONE", "450.00"); });
            go.countDown();
            List<ApiClient.Response> results = List.of(a.get(), b.get());

            assertThat(results).extracting(ApiClient.Response::status).containsExactlyInAnyOrder(201, 422);
            assertThat(results.stream().filter(r -> r.status() == 422).findFirst().orElseThrow().errorCode()).isEqualTo("COUPON_LIMIT_REACHED");
            assertThat(jdbc.queryForObject("select count(*) from coupon_redemptions where status = 'APPLIED'", Long.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isEqualTo(1);
        }

        private static void await(CountDownLatch latch) {
            try {
                latch.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
    }

    // ------------------------------------------------------------------ available offers

    @Nested
    class AvailableOffers {

        @Test
        void onlyListedUsableCouponsAreOfferedAndNothingAdminOnlyIsSent() {
            ApiClient o = owner();
            create(o, coupon("WELCOME10", "listed", true, "name", "Welcome offer", "description", "10% off your order",
                    "internalNotes", "SECRET-NOTE", "minOrderAmount", 500, "usageLimitTotal", 100));
            create(o, coupon("PRIVATE20", "discountValue", 20));
            create(o, coupon("OLD", "listed", true, "validUntil", clock.instant().minusSeconds(60).toString()));
            create(o, coupon("PAUSED", "listed", true, "active", false));

            // lassi 80 + thali 200 = 280: short of the 500 minimum
            var guest = client().post(OFFERS, "{\"lines\":" + cart(line(lassi, 1), line(thali, 1)) + "}");
            assertThat(guest.status()).as(guest.body()).isEqualTo(200);
            assertThat(guest.<List<String>>json("$.data[*].code")).containsExactly("WELCOME10");
            assertThat(guest.<Boolean>json("$.data[0].eligible")).isFalse();
            assertThat(guest.<String>json("$.data[0].reasonCode")).isEqualTo("COUPON_MIN_ORDER");
            assertThat(guest.<String>json("$.data[0].minOrderAmount")).isEqualTo("500.00");
            assertThat(guest.<String>json("$.data[0].cartSubtotal")).isEqualTo("280.00");
            assertThat(guest.<String>json("$.data[0].headline")).isEqualTo("10% off");
            assertThat(guest.body()).doesNotContain("SECRET-NOTE", "internalNotes", "usageLimit", "PRIVATE20");

            ApiClient c = loggedInCustomer("9876543210");
            var enough = c.post(OFFERS, "{\"lines\":" + cart(line(biryani, 2)) + "}");
            assertThat(enough.<Boolean>json("$.data[0].eligible")).isTrue();
            assertThat(enough.<String>json("$.data[0].discountAmount")).isEqualTo("50.00");
        }

        @Test
        void anOfferTheCustomerHasUsedUpIsNoLongerShownToThem() {
            create(owner(), coupon("ONCE", "listed", true, "usageLimitPerCustomer", 1));
            ApiClient asha = loggedInCustomer("9876543210"), ravi = loggedInCustomer("9876543211");
            String lines = cart(line(biryani, 2));
            assertThat(place(asha, lines, "ONCE", "450.00").status()).isEqualTo(201);
            assertThat(asha.post(OFFERS, "{\"lines\":" + lines + "}").<List<String>>json("$.data[*].code")).isEmpty();
            assertThat(ravi.post(OFFERS, "{\"lines\":" + lines + "}").<List<String>>json("$.data[*].code")).containsExactly("ONCE");
        }
    }
}
