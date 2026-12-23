package in.caffinogrand.api.web;

import in.caffinogrand.api.payments.domain.PaymentEventSource;
import in.caffinogrand.api.payments.service.PaymentEventProcessor;
import in.caffinogrand.api.payments.service.VerifiedPaymentEvent;
import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Phase 6 ordering: menu validation, cart, checkout, order creation, payments, handover and the
 * kitchen board, through the real HTTP stack (session, CSRF, method security) with PostgreSQL and Redis.
 */
class OrderingApiTest extends WebIntegrationTest {

    @Autowired
    PaymentEventProcessor paymentEvents;

    UUID thali, regular, large, sauce, paneer, chicken, lassi;

    @BeforeEach
    void seedMenuAndOpenOrdering() {
        UUID cat = jdbc.queryForObject("insert into food_categories (name, slug, sort_order) values ('Test Dishes', 'test-dishes', 1) returning id", UUID.class);
        thali = item(cat, "Test Thali", "test-thali", "VEG", "200.00", true);
        jdbc.update("update menu_items set prep_time_minutes = 20 where id = ?", thali);
        regular = option(thali, "PORTION", "Regular", "200.00", true, true);
        large = option(thali, "PORTION", "Large", "320.00", false, true);
        sauce = option(thali, "ADD_ON", "Extra Sauce", "25.50", false, true);
        paneer = option(thali, "ADD_ON", "Paneer", "60.00", false, false);
        chicken = item(cat, "Test Chicken", "test-chicken", "NON_VEG", "250.00", false);
        lassi = item(cat, "Test Lassi", "test-lassi", "VEG", "80.00", true);
        jdbc.update("update restaurant_settings set accepting_orders = true");
    }

    @AfterEach
    void cleanOrdering() {
        jdbc.execute("TRUNCATE payment_transactions, payments, coupon_redemptions, orders, coupons, menu_items, food_categories, business_hours CASCADE");
        jdbc.update("""
                update restaurant_settings set accepting_orders = false, tax_rate_percent = null, prices_include_tax = null,
                       packaging_charge_type = null, packaging_charge_value = null, min_order_amount = null,
                       default_prep_time_minutes = null, pickup_slot_interval_minutes = null, max_schedule_days_ahead = null,
                       self_pickup_enabled = true, drive_in_enabled = true, pay_at_pickup_enabled = true""");
    }

    // ------------------------------------------------------------------ fixtures and helpers

    private UUID item(UUID category, String name, String slug, String diet, String price, boolean available) {
        return jdbc.queryForObject("""
                insert into menu_items (category_id, name, slug, diet_type, base_price, available)
                values (?, ?, ?, ?, ?::numeric, ?) returning id""", UUID.class, category, name, slug, diet, price, available);
    }

    private UUID option(UUID item, String kind, String name, String price, boolean isDefault, boolean available) {
        return jdbc.queryForObject("""
                insert into menu_customizations (menu_item_id, kind, name, price_amount, is_default, available)
                values (?, ?, ?, ?::numeric, ?, ?) returning id""", UUID.class, item, kind, name, price, isDefault, available);
    }

    private static String line(UUID item, UUID portion, List<UUID> addOns, int qty) {
        String add = addOns.stream().map(a -> "\"" + a + "\"").collect(Collectors.joining(","));
        return "{\"menuItemId\":\"" + item + "\"," + (portion == null ? "" : "\"portionId\":\"" + portion + "\",")
                + "\"addOnIds\":[" + add + "],\"quantity\":" + qty + "}";
    }

    private static String lines(String... lines) {
        return "[" + String.join(",", lines) + "]";
    }

    private static String selfPickup(String lines, String total) {
        return order(lines, "SELF_PICKUP", "PAY_AT_PICKUP", total, "");
    }

    private static String order(String lines, String fulfilment, String payment, String total, String extra) {
        return "{\"lines\":" + lines + ",\"customerName\":\"Asha Rao\",\"fulfilmentType\":\"" + fulfilment
                + "\",\"paymentMethod\":\"" + payment + "\",\"expectedTotal\":" + total + extra + "}";
    }

    private static ApiClient.Response place(ApiClient c, String key, String body) {
        return c.post("/api/v1/customers/me/orders", body, Map.of("Idempotency-Key", key));
    }

    private static String key() {
        return UUID.randomUUID().toString();
    }

    private long placeSimple(ApiClient c) {
        var res = place(c, key(), selfPickup(lines(line(lassi, null, List.of(), 2)), "160.00"));
        assertThat(res.status()).as(res.body()).isEqualTo(201);
        return ((Number) res.json("$.data.orderNumber")).longValue();
    }

    private ApiClient manager() {
        createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        return loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
    }

    private ApiClient kitchen() {
        createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
        return loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
    }

    private static String admin(long orderNumber, String action) {
        return "/api/v1/admin/orders/" + orderNumber + "/" + action;
    }

    private void moveToReady(ApiClient staff, long n) {
        assertThat(staff.post(admin(n, "accept"), null).status()).isEqualTo(200);
        assertThat(staff.post(admin(n, "start-preparing"), null).status()).isEqualTo(200);
        assertThat(staff.post(admin(n, "ready"), null).status()).isEqualTo(200);
    }

    private String pickupCode(ApiClient customer, long n) {
        return customer.get("/api/v1/customers/me/orders/" + n).json("$.data.handoverCode");
    }

    private UUID orderId(long n) {
        return jdbc.queryForObject("select id from orders where order_number = ?", UUID.class, n);
    }

    // ================================================================== Menu

    @Nested
    class Menu {

        @Test
        void availableItemsArePricedFromTheDatabase() { // 1
            var res = client().post("/api/v1/cart/quote", "{\"lines\":" + lines(line(thali, large, List.of(sauce), 2)) + "}");
            assertThat(res.status()).isEqualTo(200);
            assertThat(res.<String>json("$.data.lines[0].unitPrice")).isEqualTo("345.50");
            assertThat(res.<String>json("$.data.lines[0].lineTotal")).isEqualTo("691.00");
            assertThat(res.<String>json("$.data.charges.subtotal")).isEqualTo("691.00");
            assertThat(res.<String>json("$.data.charges.total")).isEqualTo("691.00");
            assertThat(res.<String>json("$.data.charges.taxRatePercent")).isNull(); // not configured → no tax line
            assertThat(res.<Boolean>json("$.data.checkoutReady")).isTrue();
        }

        @Test
        void unavailableItemsCannotBeOrdered() { // 2
            var quote = client().post("/api/v1/cart/quote", "{\"lines\":" + lines(line(chicken, null, List.of(), 1), line(lassi, null, List.of(), 1)) + "}");
            assertThat(quote.<String>json("$.data.lines[0].issue")).isEqualTo("ITEM_UNAVAILABLE");
            assertThat(quote.<Boolean>json("$.data.checkoutReady")).isFalse();
            assertThat(quote.<String>json("$.data.charges.subtotal")).isEqualTo("80.00"); // unavailable line not charged

            ApiClient c = loggedInCustomer("9876543210");
            var res = place(c, key(), selfPickup(lines(line(chicken, null, List.of(), 1)), "250.00"));
            assertThat(res.status()).isEqualTo(409);
            assertThat(res.errorCode()).isEqualTo("CART_INVALID");
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isZero();
        }

        @Test
        void invalidCustomisationsAreRejected() { // 3
            UUID otherPortion = option(lassi, "PORTION", "Glass", "80.00", true, true);
            var res = client().post("/api/v1/cart/quote", "{\"lines\":" + lines(
                    line(thali, otherPortion, List.of(), 1),          // portion of another dish
                    line(thali, regular, List.of(UUID.randomUUID()), 1), // unknown add-on
                    line(thali, regular, List.of(paneer), 1),        // unavailable add-on
                    line(thali, null, List.of(), 1),                 // portion required
                    line(thali, regular, List.of(sauce, sauce), 1))  // same add-on twice
                    + "}");
            assertThat(res.<List<String>>json("$.data.lines[*].issue"))
                    .containsExactly("OPTION_INVALID", "OPTION_INVALID", "OPTION_UNAVAILABLE", "PORTION_REQUIRED", "OPTION_INVALID");
            assertThat(res.<Boolean>json("$.data.checkoutReady")).isFalse();
        }

        @Test
        void priceChangesAreDetectedAndPastOrdersKeepTheirSnapshot() { // 4
            ApiClient c = loggedInCustomer("9876543210");
            String cart = lines(line(lassi, null, List.of(), 1));
            jdbc.update("update menu_items set base_price = 95.00 where id = ?", lassi);
            var stale = place(c, key(), selfPickup(cart, "80.00"));
            assertThat(stale.status()).isEqualTo(409);
            assertThat(stale.errorCode()).isEqualTo("PRICE_CHANGED");

            var ok = place(c, key(), selfPickup(cart, "95.00"));
            assertThat(ok.status()).isEqualTo(201);
            long n = ((Number) ok.json("$.data.orderNumber")).longValue();
            jdbc.update("update menu_items set base_price = 120.00 where id = ?", lassi);
            var later = c.get("/api/v1/customers/me/orders/" + n);
            assertThat(later.<String>json("$.data.items[0].unitPrice")).isEqualTo("95.00");
            assertThat(later.<String>json("$.data.charges.total")).isEqualTo("95.00");
        }
    }

    // ================================================================== Cart

    @Nested
    class Cart {

        @Test
        void addRemoveAndUpdateQuantityInTheSavedCart() { // 5, 6, 7
            ApiClient c = loggedInCustomer("9876543210");
            assertThat(c.get("/api/v1/customers/me/cart").<List<?>>json("$.data.lines")).isEmpty();

            // add two lines
            var put = c.put("/api/v1/customers/me/cart", "{\"lines\":" + lines(line(lassi, null, List.of(), 1), line(thali, regular, List.of(), 1)) + "}");
            assertThat(put.status()).isEqualTo(200);
            assertThat(c.get("/api/v1/customers/me/cart").<List<?>>json("$.data.lines")).hasSize(2);

            // update quantity and remove the thali
            c.put("/api/v1/customers/me/cart", "{\"lines\":" + lines(line(lassi, null, List.of(), 3)) + "}");
            var saved = c.get("/api/v1/customers/me/cart");
            assertThat(saved.<List<?>>json("$.data.lines")).hasSize(1);
            assertThat(saved.<Integer>json("$.data.lines[0].quantity")).isEqualTo(3);

            var quote = c.post("/api/v1/cart/quote", "{\"lines\":" + lines(line(lassi, null, List.of(), 3)) + "}");
            assertThat(quote.<String>json("$.data.charges.total")).isEqualTo("240.00");
            assertThat(quote.<Integer>json("$.data.itemCount")).isEqualTo(3);

            // empty cart clears it; another customer never sees it
            assertThat(loggedInCustomer("9123456789").get("/api/v1/customers/me/cart").<List<?>>json("$.data.lines")).isEmpty();
            c.put("/api/v1/customers/me/cart", "{\"lines\":[]}");
            assertThat(c.get("/api/v1/customers/me/cart").<List<?>>json("$.data.lines")).isEmpty();
            assertThat(client().get("/api/v1/customers/me/cart").status()).isEqualTo(401);
        }

        @Test
        void invalidQuantitiesAreRejected() { // 8
            for (int qty : new int[]{0, -1, 100}) {
                var res = client().post("/api/v1/cart/quote", "{\"lines\":" + lines(line(lassi, null, List.of(), qty)) + "}");
                assertThat(res.status()).as("qty " + qty).isEqualTo(400);
                assertThat(res.errorCode()).isEqualTo("VALIDATION_FAILED");
            }
            ApiClient c = loggedInCustomer("9876543210");
            assertThat(place(c, key(), selfPickup(lines(line(lassi, null, List.of(), 0)), "0.00")).status()).isEqualTo(400);
        }

        @Test
        void cartIsRevalidatedAgainstTheLiveMenu() { // 9
            String cart = "{\"lines\":" + lines(line(lassi, null, List.of(), 1), line(thali, large, List.of(), 1)) + "}";
            assertThat(client().post("/api/v1/cart/quote", cart).<Boolean>json("$.data.checkoutReady")).isTrue();

            jdbc.update("update menu_items set archived_at = now() where id = ?", lassi);   // removed from menu
            jdbc.update("update menu_customizations set available = false where id = ?", large); // portion sold out
            var res = client().post("/api/v1/cart/quote", cart);
            assertThat(res.<List<String>>json("$.data.lines[*].issue")).containsExactly("ITEM_NOT_FOUND", "OPTION_UNAVAILABLE");
            assertThat(res.<List<?>>json("$.data.issues")).hasSize(2);
            assertThat(res.<Boolean>json("$.data.checkoutReady")).isFalse();
        }
    }

    // ================================================================== Checkout

    @Nested
    class Checkout {

        @Test
        void selfPickupOrderIsPlaced() { // 10
            ApiClient c = loggedInCustomer("9876543210");
            var res = place(c, key(), selfPickup(lines(line(thali, regular, List.of(sauce), 1)), "225.50"));
            assertThat(res.status()).as(res.body()).isEqualTo(201);
            assertThat(res.<String>json("$.data.status")).isEqualTo("PLACED");
            assertThat(res.<String>json("$.data.paymentStatus")).isEqualTo("UNPAID");
            assertThat(res.<String>json("$.data.paymentMethod")).isEqualTo("PAY_AT_PICKUP");
            assertThat(res.<String>json("$.data.pickup.method")).isEqualTo("SELF_PICKUP");
            assertThat(res.<String>json("$.data.handoverCode")).matches("^[0-9]{6}$");
            assertThat(res.<String>json("$.data.timeline[0].state")).isEqualTo("CURRENT");
            assertThat(res.<Boolean>json("$.data.canCancel")).isTrue();
            assertThat(res.<String>json("$.data.items[0].options[0]")).isEqualTo("Regular");
        }

        @Test
        void driveInNeedsAVehicleAndNormalisesTheNumber() { // 11
            ApiClient c = loggedInCustomer("9876543210");
            String cart = lines(line(lassi, null, List.of(), 1));
            var missing = place(c, key(), order(cart, "DRIVE_IN", "PAY_AT_PICKUP", "80.00", ",\"vehicleType\":\"CAR\""));
            assertThat(missing.status()).isEqualTo(400);
            assertThat(missing.<String>json("$.error.fields[0].field")).isEqualTo("vehicleNumber");

            var res = place(c, key(), order(cart, "DRIVE_IN", "PAY_AT_PICKUP", "80.00",
                    ",\"vehicleType\":\"CAR\",\"vehicleNumber\":\" ts 02  ab 1234 \",\"vehicleDescription\":\"White hatchback\""));
            assertThat(res.status()).as(res.body()).isEqualTo(201);
            assertThat(res.<String>json("$.data.pickup.method")).isEqualTo("DRIVE_IN");
            assertThat(res.<String>json("$.data.pickup.vehicleNumber")).isEqualTo("TS 02 AB 1234");
            assertThat(res.<String>json("$.data.pickup.vehicleType")).isEqualTo("CAR");
            assertThat(res.<Boolean>json("$.data.canNotifyArrival")).isFalse(); // only once ready
        }

        @Test
        void deliveryCodAndOnlinePaymentAreRefused() { // 12
            ApiClient c = loggedInCustomer("9876543210");
            String cart = lines(line(lassi, null, List.of(), 1));
            var delivery = place(c, key(), order(cart, "DELIVERY", "PAY_AT_PICKUP", "80.00", ""));
            assertThat(delivery.status()).isEqualTo(422);
            assertThat(delivery.errorCode()).isEqualTo("DELIVERY_UNAVAILABLE");
            assertThat(place(c, key(), order(cart, "SELF_PICKUP", "COD", "80.00", "")).errorCode()).isEqualTo("PAYMENT_METHOD_UNAVAILABLE");
            assertThat(place(c, key(), order(cart, "SELF_PICKUP", "ONLINE", "80.00", "")).errorCode()).isEqualTo("PAYMENT_METHOD_UNAVAILABLE");
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isZero();

            var options = client().get("/api/v1/public/ordering");
            assertThat(options.<Boolean>json("$.data.pickupMethods[2].available")).isFalse();
            assertThat(options.<String>json("$.data.pickupMethods[2].note")).isEqualTo("Coming soon");
            assertThat(options.<Boolean>json("$.data.paymentMethods[0].available")).isFalse();
        }

        @Test
        void invalidCustomerDetailsAreRejected() { // 13
            ApiClient c = loggedInCustomer("9876543210");
            String cart = lines(line(lassi, null, List.of(), 1));
            var blank = place(c, key(), cart.isEmpty() ? null : "{\"lines\":" + cart
                    + ",\"customerName\":\" \",\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":80.00}");
            assertThat(blank.status()).isEqualTo(400);
            assertThat(blank.<List<String>>json("$.error.fields[*].field")).contains("customerName");

            var digits = place(c, key(), "{\"lines\":" + cart
                    + ",\"customerName\":\"12345\",\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":80.00}");
            assertThat(digits.status()).isEqualTo(400);
            assertThat(digits.<String>json("$.error.fields[0].field")).isEqualTo("customerName");

            var email = place(c, key(), order(cart, "SELF_PICKUP", "PAY_AT_PICKUP", "80.00", ",\"email\":\"not-an-email\""));
            assertThat(email.status()).isEqualTo(400);

            var noKey = c.post("/api/v1/customers/me/orders", selfPickup(cart, "80.00"));
            assertThat(noKey.errorCode()).isEqualTo("IDEMPOTENCY_KEY_REQUIRED");
            assertThat(client().post("/api/v1/customers/me/orders", selfPickup(cart, "80.00")).status()).isEqualTo(401);
        }

        @Test
        void pickupTimesMustBeOfferedSlots() { // 14
            ApiClient c = loggedInCustomer("9876543210");
            String cart = lines(line(lassi, null, List.of(), 1));
            Instant someTime = Instant.now().plusSeconds(3600);
            var notConfigured = place(c, key(), order(cart, "SELF_PICKUP", "PAY_AT_PICKUP", "80.00", ",\"scheduledFor\":\"" + someTime + "\""));
            assertThat(notConfigured.errorCode()).isEqualTo("SCHEDULING_UNAVAILABLE");

            // Configure 15-minute slots, 15-minute prep and 24-hour ordering windows.
            jdbc.update("update restaurant_settings set pickup_slot_interval_minutes = 15, default_prep_time_minutes = 15, max_schedule_days_ahead = 1");
            for (int d = 1; d <= 7; d++) {
                jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at, closes_next_day) values ('ORDERING', ?, '00:00', '00:00', true)", d);
            }
            var options = client().get("/api/v1/public/ordering?items=" + lassi);
            assertThat(options.<Integer>json("$.data.asapMinutes")).isEqualTo(15);
            List<String> starts = options.json("$.data.slots[*].start");
            assertThat(starts).isNotEmpty();
            assertThat(Instant.parse(starts.getFirst())).isAfterOrEqualTo(Instant.now().plusSeconds(14 * 60));

            var offGrid = place(c, key(), order(cart, "SELF_PICKUP", "PAY_AT_PICKUP", "80.00",
                    ",\"scheduledFor\":\"" + Instant.parse(starts.get(1)).plusSeconds(60) + "\""));
            assertThat(offGrid.status()).isEqualTo(422);
            assertThat(offGrid.errorCode()).isEqualTo("INVALID_PICKUP_TIME");
            var past = place(c, key(), order(cart, "SELF_PICKUP", "PAY_AT_PICKUP", "80.00", ",\"scheduledFor\":\"2020-01-01T10:00:00Z\""));
            assertThat(past.errorCode()).isEqualTo("INVALID_PICKUP_TIME");

            var ok = place(c, key(), order(cart, "SELF_PICKUP", "PAY_AT_PICKUP", "80.00", ",\"scheduledFor\":\"" + starts.get(1) + "\""));
            assertThat(ok.status()).as(ok.body()).isEqualTo(201);
            assertThat(Instant.parse(ok.json("$.data.scheduledFor"))).isEqualTo(Instant.parse(starts.get(1)));
            assertThat(Instant.parse(ok.json("$.data.pickup.slotStart"))).isEqualTo(Instant.parse(starts.get(1)));
        }

        @Test
        void orderingCanBePausedAndHasAMinimumOrder() {
            ApiClient c = loggedInCustomer("9876543210");
            jdbc.update("update restaurant_settings set min_order_amount = 100.00");
            var small = place(c, key(), selfPickup(lines(line(lassi, null, List.of(), 1)), "80.00"));
            assertThat(small.errorCode()).isEqualTo("MIN_ORDER_NOT_MET");
            jdbc.update("update restaurant_settings set accepting_orders = false");
            var paused = place(c, key(), selfPickup(lines(line(lassi, null, List.of(), 2)), "160.00"));
            assertThat(paused.status()).isEqualTo(409);
            assertThat(paused.errorCode()).isEqualTo("ORDERING_PAUSED");
        }
    }

    // ================================================================== Orders

    @Nested
    class Orders {

        @Test
        void orderTotalsAndSnapshotsAreCalculatedOnTheServer() { // 15
            jdbc.update("update restaurant_settings set tax_rate_percent = 5.00, prices_include_tax = false, packaging_charge_type = 'PER_ITEM', packaging_charge_value = 10.00");
            jdbc.update("insert into coupons (code, discount_type, discount_value, max_discount_amount) values ('SAVE10', 'PERCENT', 10, 50)");
            ApiClient c = loggedInCustomer("9876543210");
            String cart = lines(line(thali, large, List.of(sauce), 2), line(lassi, null, List.of(), 1));
            // subtotal 691.00 + 80.00 = 771.00; discount 10% = 77.10 capped at 50.00; taxable 721.00; GST 5% = 36.05;
            // packaging 3 × 10.00 = 30.00; total = 771.00 + 36.05 + 30.00 − 50.00 = 787.05
            var quote = c.post("/api/v1/cart/quote", "{\"lines\":" + cart + ",\"couponCode\":\"save10\"}");
            assertThat(quote.<String>json("$.data.charges.total")).isEqualTo("787.05");
            assertThat(quote.<String>json("$.data.coupon.discountAmount")).isEqualTo("50.00");

            var res = place(c, key(), order(cart, "SELF_PICKUP", "PAY_AT_PICKUP", "787.05", ",\"couponCode\":\"save10\",\"kitchenNote\":\"Less spicy\""));
            assertThat(res.status()).as(res.body()).isEqualTo(201);
            Map<String, Object> row = jdbc.queryForMap("select * from orders");
            assertThat(row.get("subtotal_amount")).isEqualTo(new BigDecimal("771.00"));
            assertThat(row.get("discount_amount")).isEqualTo(new BigDecimal("50.00"));
            assertThat(row.get("tax_amount")).isEqualTo(new BigDecimal("36.05"));
            assertThat(row.get("tax_rate_percent")).isEqualTo(new BigDecimal("5.00"));
            assertThat(row.get("packaging_amount")).isEqualTo(new BigDecimal("30.00"));
            assertThat(row.get("total_amount")).isEqualTo(new BigDecimal("787.05"));
            assertThat(row.get("coupon_code")).isEqualTo("SAVE10");
            assertThat(row.get("kitchen_note")).isEqualTo("Less spicy");
            assertThat(row.get("customer_phone_e164")).isEqualTo("+919876543210");
            assertThat(jdbc.queryForList("select item_name, unit_price, quantity, line_total from order_items order by line_total desc"))
                    .extracting(m -> m.get("item_name") + "|" + m.get("unit_price") + "|" + m.get("quantity") + "|" + m.get("line_total"))
                    .containsExactly("Test Thali|345.50|2|691.00", "Test Lassi|80.00|1|80.00");
            assertThat(jdbc.queryForList("select name from order_item_customizations order by kind, name", String.class))
                    .containsExactly("Extra Sauce", "Large");
            assertThat(jdbc.queryForObject("select count(*) from order_status_history where to_status = 'PLACED' and actor_type = 'CUSTOMER'", Long.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("select count(*) from coupon_redemptions where status = 'APPLIED'", Long.class)).isEqualTo(1);
            assertThat(auditRows("order.placed")).hasSize(1);

            // inclusive GST adds nothing to the total, only reports the GST it contains
            jdbc.update("update restaurant_settings set prices_include_tax = true, packaging_charge_type = 'NONE'");
            var inclusive = c.post("/api/v1/cart/quote", "{\"lines\":" + lines(line(lassi, null, List.of(), 1)) + "}");
            assertThat(inclusive.<String>json("$.data.charges.total")).isEqualTo("80.00");
            assertThat(inclusive.<String>json("$.data.charges.taxAmount")).isEqualTo("0.00");
            assertThat(inclusive.<String>json("$.data.charges.taxIncludedAmount")).isEqualTo("3.81");
        }

        @Test
        void duplicateSubmissionsCreateOneOrder() { // 16
            ApiClient c = loggedInCustomer("9876543210");
            String k = key();
            String body = selfPickup(lines(line(lassi, null, List.of(), 1)), "80.00");
            var first = place(c, k, body);
            var again = place(c, k, body);
            assertThat(first.status()).isEqualTo(201);
            assertThat(again.status()).isEqualTo(200);
            assertThat((Object) again.json("$.data.orderNumber")).isEqualTo(first.json("$.data.orderNumber"));
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isEqualTo(1);

            var different = place(c, k, selfPickup(lines(line(lassi, null, List.of(), 2)), "160.00"));
            assertThat(different.status()).isEqualTo(409);
            assertThat(different.errorCode()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
            var otherCustomer = place(loggedInCustomer("9123456789"), k, body);
            assertThat(otherCustomer.errorCode()).isEqualTo("IDEMPOTENCY_KEY_REUSED");

            // Concurrent double-click: exactly one order.
            String k2 = key();
            List<CompletableFuture<Integer>> calls = new ArrayList<>();
            for (int i = 0; i < 4; i++) calls.add(CompletableFuture.supplyAsync(() -> place(c, k2, body).status()));
            List<Integer> statuses = calls.stream().map(CompletableFuture::join).toList();
            assertThat(statuses).containsOnly(200, 201);
            assertThat(statuses).filteredOn(s -> s == 201).hasSize(1);
            assertThat(jdbc.queryForObject("select count(*) from orders where idempotency_key = ?", Long.class, k2)).isEqualTo(1);
        }

        @Test
        void clientPricesAreNeverTrusted() { // 17
            ApiClient c = loggedInCustomer("9876543210");
            // Extra price fields are ignored; the declared total must match the server's.
            String tampered = "[{\"menuItemId\":\"" + thali + "\",\"portionId\":\"" + large + "\",\"addOnIds\":[],\"quantity\":1,"
                    + "\"unitPrice\":\"1.00\",\"price\":1}]";
            var cheap = place(c, key(), "{\"lines\":" + tampered + ",\"customerName\":\"Asha Rao\",\"fulfilmentType\":\"SELF_PICKUP\","
                    + "\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":1.00,\"subtotal\":1.00,\"total\":1.00}");
            assertThat(cheap.status()).isEqualTo(409);
            assertThat(cheap.errorCode()).isEqualTo("PRICE_CHANGED");
            assertThat(jdbc.queryForObject("select count(*) from orders", Long.class)).isZero();

            var real = place(c, key(), "{\"lines\":" + tampered + ",\"customerName\":\"Asha Rao\",\"fulfilmentType\":\"SELF_PICKUP\","
                    + "\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":320.00,\"total\":1.00}");
            assertThat(real.status()).isEqualTo(201);
            assertThat(jdbc.queryForObject("select total_amount from orders", BigDecimal.class)).isEqualByComparingTo("320.00");
        }

        @Test
        void unknownItemsAreRejected() { // 18
            ApiClient c = loggedInCustomer("9876543210");
            var res = place(c, key(), selfPickup(lines(line(UUID.randomUUID(), null, List.of(), 1)), "0.00"));
            assertThat(res.status()).isEqualTo(409);
            assertThat(res.errorCode()).isEqualTo("CART_INVALID");
            var malformed = place(c, key(), selfPickup("[{\"menuItemId\":\"not-a-uuid\",\"quantity\":1}]", "0.00"));
            assertThat(malformed.status()).isEqualTo(400);
        }

        @Test
        void customersOnlyAccessTheirOwnOrders() { // 19
            ApiClient alice = loggedInCustomer("9876543210");
            ApiClient bob = loggedInCustomer("9123456789");
            long n = placeSimple(alice);
            assertThat(alice.get("/api/v1/customers/me/orders/" + n).status()).isEqualTo(200);
            assertThat(bob.get("/api/v1/customers/me/orders/" + n).status()).isEqualTo(404);
            assertThat(bob.post("/api/v1/customers/me/orders/" + n + "/cancel", null).status()).isEqualTo(404);
            assertThat(bob.get("/api/v1/customers/me/orders").<List<?>>json("$.data")).isEmpty();
            assertThat(alice.get("/api/v1/admin/orders").status()).isEqualTo(403);
            assertThat(client().get("/api/v1/customers/me/orders/" + n).status()).isEqualTo(401);
            assertThat(jdbc.queryForObject("select status from orders", String.class)).isEqualTo("PLACED");
        }

        @Test
        void statusTransitionsFollowTheWorkflow() { // 20
            jdbc.update("insert into coupons (code, discount_type, discount_value) values ('FLAT20', 'FLAT', 20)");
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            var placed = place(c, key(), order(lines(line(lassi, null, List.of(), 2)), "SELF_PICKUP", "PAY_AT_PICKUP", "140.00", ",\"couponCode\":\"FLAT20\""));
            long n = ((Number) placed.json("$.data.orderNumber")).longValue();

            assertThat(m.post(admin(n, "ready"), null).errorCode()).isEqualTo("INVALID_TRANSITION");          // skip ahead
            assertThat(m.post(admin(n, "start-preparing"), null).errorCode()).isEqualTo("INVALID_TRANSITION");
            assertThat(m.post(admin(n, "accept"), null).status()).isEqualTo(200);
            assertThat(m.post(admin(n, "accept"), null).errorCode()).isEqualTo("INVALID_TRANSITION");         // twice
            assertThat(c.post("/api/v1/customers/me/orders/" + n + "/cancel", null).errorCode()).isEqualTo("CANNOT_CANCEL");

            long second = placeSimple(c);
            var cancelled = c.post("/api/v1/customers/me/orders/" + second + "/cancel", "{\"reason\":\"Ordered by mistake\"}");
            assertThat(cancelled.<String>json("$.data.status")).isEqualTo("CANCELLED");
            assertThat(cancelled.<String>json("$.data.handoverCode")).isNull();
            assertThat(m.post(admin(second, "accept"), null).errorCode()).isEqualTo("INVALID_TRANSITION");

            var rejected = m.post(admin(n, "reject"), "{\"reason\":\"Out of stock\"}");
            assertThat(rejected.<String>json("$.data.status")).isEqualTo("REJECTED");
            assertThat(jdbc.queryForObject("select status from coupon_redemptions", String.class)).isEqualTo("REVERSED");
            List<String> history = jdbc.queryForList("select to_status from order_status_history where order_id = ? order by created_at", String.class, orderId(n));
            assertThat(history).containsExactly("PLACED", "ACCEPTED", "REJECTED");
            assertThat(c.get("/api/v1/customers/me/orders/" + n).<List<String>>json("$.data.timeline[*].state"))
                    .containsExactly("DONE", "DONE", "SKIPPED", "SKIPPED", "SKIPPED", "CURRENT");
        }
    }

    // ================================================================== Payments

    @Nested
    class Payments {

        @Test
        void cashCollectionMarksTheOrderPaid() { // 21
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            long n = placeSimple(c);
            var res = m.post(admin(n, "payments/counter"), "{\"amount\":160.00}");
            assertThat(res.status()).as(res.body()).isEqualTo(200);
            assertThat(res.<String>json("$.data.paymentStatus")).isEqualTo("PAID");
            assertThat(res.<String>json("$.data.payments[0].method")).isEqualTo("CASH");
            assertThat(res.<String>json("$.data.payments[0].collectedBy")).isEqualTo("manager");
            Map<String, Object> p = jdbc.queryForMap("select * from payments");
            assertThat(p.get("status")).isEqualTo("CAPTURED");
            assertThat(p.get("collected_by_user_id")).isNotNull();
            assertThat(p.get("collected_at")).isNotNull();
            assertThat(jdbc.queryForObject("select type from payment_transactions", String.class)).isEqualTo("CASH_COLLECTION");
            assertThat(auditRows("payment.counter_collected")).hasSize(1);
            assertThat(c.get("/api/v1/customers/me/orders/" + n).<String>json("$.data.paymentStatus")).isEqualTo("PAID");
            assertThat(c.post("/api/v1/customers/me/orders/" + n + "/cancel", null).errorCode()).isEqualTo("CANNOT_CANCEL");
        }

        @Test
        void cashCannotBeCollectedTwiceOrWithTheWrongAmount() { // 22
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            long n = placeSimple(c);
            assertThat(m.post(admin(n, "payments/counter"), "{\"amount\":100.00}").errorCode()).isEqualTo("AMOUNT_MISMATCH");
            assertThat(m.post(admin(n, "payments/counter"), "{\"amount\":160.00,\"method\":\"RAZORPAY\"}").errorCode()).isEqualTo("INVALID_PAYMENT_METHOD");
            assertThat(m.post(admin(n, "payments/counter"), "{\"amount\":160.00}").status()).isEqualTo(200);
            var twice = m.post(admin(n, "payments/counter"), "{\"amount\":160.00}");
            assertThat(twice.status()).isEqualTo(409);
            assertThat(twice.errorCode()).isEqualTo("ALREADY_PAID");
            assertThat(kitchen().post(admin(n, "payments/counter"), "{\"amount\":160.00}").status()).isEqualTo(403);
            assertThat(jdbc.queryForObject("select count(*) from payments", Long.class)).isEqualTo(1);
            // The database refuses a second successful payment even if the service check were bypassed.
            assertThatThrownBy(() -> jdbc.update("""
                    insert into payments (purpose, order_id, method, status, amount, idempotency_key, collected_by_user_id, collected_at, captured_at)
                    select 'ORDER', id, 'CASH', 'CAPTURED', total_amount, 'dup', (select user_id from staff limit 1), now(), now() from orders""")).isInstanceOf(DataIntegrityViolationException.class);
        }

        @Test
        void paymentStatusCannotBeSetWithoutACapturedPayment() { // 23
            ApiClient c = loggedInCustomer("9876543210");
            long n = placeSimple(c);
            assertThatThrownBy(() -> jdbc.update("update orders set payment_status = 'PAID' where order_number = ?", n))
                    .isInstanceOf(DataIntegrityViolationException.class);
            // No customer endpoint can change the payment status.
            assertThat(c.patch("/api/v1/customers/me/orders/" + n, "{\"paymentStatus\":\"PAID\"}").status()).isIn(403, 404, 405);
            assertThat(c.post("/api/v1/admin/orders/" + n + "/payments/counter", "{\"amount\":160.00}").status()).isEqualTo(403);
            assertThat(jdbc.queryForObject("select payment_status from orders", String.class)).isEqualTo("UNPAID");
            assertThatThrownBy(() -> new VerifiedPaymentEvent("order_x", "pay_x", VerifiedPaymentEvent.Type.CAPTURED,
                    new BigDecimal("160.00"), "upi", null, null, PaymentEventSource.CHECKOUT_CALLBACK, false, Instant.now()))
                    .isInstanceOf(IllegalArgumentException.class);
        }

        @Test
        void failedAndRetriedOnlinePaymentsAreTrackedIdempotently() { // 24
            ApiClient c = loggedInCustomer("9876543210");
            UUID customerId = jdbc.queryForObject("select id from customers", UUID.class);
            UUID orderId = UUID.randomUUID();
            jdbc.update("""
                    insert into orders (id, customer_id, customer_name, customer_phone_e164, fulfilment_type, status, payment_method,
                                        subtotal_amount, total_amount, idempotency_key)
                    values (?, ?, 'Asha Rao', '+919876543210', 'SELF_PICKUP', 'PENDING_PAYMENT', 'ONLINE', 160.00, 160.00, 'online-test-1')""", orderId, customerId);
            jdbc.update("insert into order_status_history (order_id, to_status, actor_type) values (?, 'PENDING_PAYMENT', 'CUSTOMER')", orderId);
            jdbc.update("insert into payments (purpose, order_id, method, status, amount, razorpay_order_id, idempotency_key) values ('ORDER', ?, 'RAZORPAY', 'CREATED', 160.00, 'order_A', 'attempt-1')", orderId);

            var failed = new VerifiedPaymentEvent("order_A", "pay_1", VerifiedPaymentEvent.Type.FAILED, new BigDecimal("160.00"),
                    "upi", "BAD_REQUEST_ERROR", "Payment declined", PaymentEventSource.WEBHOOK, true, Instant.now());
            assertThat(paymentEvents.apply(failed)).isEqualTo(PaymentEventProcessor.Outcome.APPLIED);
            assertThat(paymentEvents.apply(failed)).isEqualTo(PaymentEventProcessor.Outcome.DUPLICATE);
            assertThat(jdbc.queryForObject("select status from payments where razorpay_order_id = 'order_A'", String.class)).isEqualTo("FAILED");
            assertThat(jdbc.queryForObject("select payment_status from orders where id = ?", String.class, orderId)).isEqualTo("FAILED");
            assertThat(jdbc.queryForObject("select status from orders where id = ?", String.class, orderId)).isEqualTo("PENDING_PAYMENT");
            assertThat(manager().get("/api/v1/admin/orders").<List<?>>json("$.data.orders")).isEmpty(); // not on the kitchen board

            // Retry on the same Razorpay order (one per food order since V13); a wrong amount never captures, the right one does (once).
            assertThat(paymentEvents.apply(new VerifiedPaymentEvent("order_A", "pay_2", VerifiedPaymentEvent.Type.CAPTURED, new BigDecimal("1.00"),
                    "upi", null, null, PaymentEventSource.WEBHOOK, true, Instant.now()))).isEqualTo(PaymentEventProcessor.Outcome.AMOUNT_MISMATCH);
            assertThat(jdbc.queryForObject("select payment_status from orders where id = ?", String.class, orderId)).isEqualTo("FAILED");
            var captured = new VerifiedPaymentEvent("order_A", "pay_3", VerifiedPaymentEvent.Type.CAPTURED, new BigDecimal("160.00"),
                    "upi", null, null, PaymentEventSource.WEBHOOK, true, Instant.now());
            assertThat(paymentEvents.apply(captured)).isEqualTo(PaymentEventProcessor.Outcome.APPLIED);
            assertThat(paymentEvents.apply(captured)).isEqualTo(PaymentEventProcessor.Outcome.DUPLICATE);
            assertThat(jdbc.queryForObject("select payment_status from orders where id = ?", String.class, orderId)).isEqualTo("PAID");
            assertThat(jdbc.queryForObject("select status from orders where id = ?", String.class, orderId)).isEqualTo("PLACED");
            // A late failure for the captured attempt never downgrades it.
            assertThat(paymentEvents.apply(new VerifiedPaymentEvent("order_A", "pay_3", VerifiedPaymentEvent.Type.FAILED, new BigDecimal("160.00"),
                    "upi", "X", "late", PaymentEventSource.WEBHOOK, true, Instant.now()))).isEqualTo(PaymentEventProcessor.Outcome.IGNORED_ALREADY_FINAL);
            assertThat(jdbc.queryForObject("select status from payments where razorpay_order_id = 'order_A'", String.class)).isEqualTo("CAPTURED");
            assertThat(paymentEvents.apply(new VerifiedPaymentEvent("order_unknown", "pay_9", VerifiedPaymentEvent.Type.CAPTURED, new BigDecimal("1.00"),
                    "upi", null, null, PaymentEventSource.WEBHOOK, true, Instant.now()))).isEqualTo(PaymentEventProcessor.Outcome.UNKNOWN_PAYMENT);
        }
    }

    // ================================================================== Handover

    @Nested
    class Handover {

        @Test
        void correctCodeCompletesTheOrder() { // 25
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            long n = placeSimple(c);
            String code = pickupCode(c, n);
            moveToReady(m, n);
            assertThat(m.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}").errorCode()).isEqualTo("PAYMENT_REQUIRED");
            m.post(admin(n, "payments/counter"), "{\"amount\":160.00}");
            var done = m.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}");
            assertThat(done.status()).as(done.body()).isEqualTo(200);
            assertThat(done.<String>json("$.data.status")).isEqualTo("COMPLETED");
            assertThat(done.<String>json("$.data.pickup.handedOverBy")).isEqualTo("manager");
            Map<String, Object> pickup = jdbc.queryForMap("select * from pickup_details");
            assertThat(pickup.get("handed_over_at")).isNotNull();
            assertThat(pickup.get("handed_over_by_user_id")).isNotNull();
            var mine = c.get("/api/v1/customers/me/orders/" + n);
            assertThat(mine.<String>json("$.data.handoverCode")).isNull();
            assertThat(mine.<List<String>>json("$.data.timeline[*].state")).containsOnly("DONE");
            assertThat(auditRows("order.handed_over")).hasSize(1);
        }

        @Test
        void wrongCodesAreCountedAndLimited() { // 26
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            long n = placeSimple(c);
            String code = pickupCode(c, n);
            String wrong = code.equals("000000") ? "111111" : "000000";
            moveToReady(m, n);
            m.post(admin(n, "payments/counter"), "{\"amount\":160.00}");
            var bad = m.post(admin(n, "handover"), "{\"code\":\"" + wrong + "\"}");
            assertThat(bad.status()).isEqualTo(422);
            assertThat(bad.errorCode()).isEqualTo("HANDOVER_CODE_INVALID");
            assertThat(jdbc.queryForObject("select handover_failed_attempts from pickup_details", Integer.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("select status from orders", String.class)).isEqualTo("READY");
            assertThat(auditRows("order.handover_failed")).hasSize(1);
            assertThat(m.post(admin(n, "handover"), "{\"code\":\"12ab\"}").status()).isEqualTo(400);
            for (int i = 0; i < 4; i++) m.post(admin(n, "handover"), "{\"code\":\"" + wrong + "\"}");
            var locked = m.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}");
            assertThat(locked.status()).isEqualTo(429);
            assertThat(locked.errorCode()).isEqualTo("HANDOVER_LOCKED");
            assertThat(jdbc.queryForObject("select handover_failed_attempts from pickup_details", Integer.class)).isEqualTo(5);
        }

        @Test
        void aCodeCannotBeUsedTwice() { // 27
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            long n = placeSimple(c);
            String code = pickupCode(c, n);
            moveToReady(m, n);
            m.post(admin(n, "payments/counter"), "{\"amount\":160.00}");
            assertThat(m.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}").status()).isEqualTo(200);
            var reuse = m.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}");
            assertThat(reuse.status()).isEqualTo(409);
            assertThat(reuse.errorCode()).isEqualTo("ALREADY_HANDED_OVER");
            // Codes are per order: another order's code does not work.
            long other = placeSimple(c);
            assertThat(pickupCode(c, other)).isNotEqualTo(code).matches("^[0-9]{6}$");
        }

        @Test
        void onlyAuthorisedStaffCanHandOver() { // 28
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            long n = placeSimple(c);
            String code = pickupCode(c, n);
            assertThat(m.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}").errorCode()).isEqualTo("INVALID_TRANSITION"); // not ready
            moveToReady(m, n);
            m.post(admin(n, "payments/counter"), "{\"amount\":160.00}");
            assertThat(c.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}").status()).isEqualTo(403);
            assertThat(client().post(admin(n, "handover"), "{\"code\":\"" + code + "\"}").status()).isEqualTo(401);
            // A staff member whose role lacks orders.hand_over is refused by the backend.
            createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
            String revoke = """
                    delete from role_permissions where role_id = (select id from roles where code = 'KITCHEN_STAFF')
                       and permission_id = (select id from permissions where code = 'orders.hand_over')""";
            String restore = """
                    insert into role_permissions (role_id, permission_id)
                    select r.id, p.id from roles r, permissions p where r.code = 'KITCHEN_STAFF' and p.code = 'orders.hand_over'
                    on conflict do nothing""";
            try {
                jdbc.update(revoke);
                ApiClient withoutPermission = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
                assertThat(withoutPermission.post(admin(n, "handover"), "{\"code\":\"" + code + "\"}").status()).isEqualTo(403);
            } finally {
                jdbc.update(restore);
            }
            assertThat(jdbc.queryForObject("select status from orders", String.class)).isEqualTo("READY");
            // Kitchen staff hold orders.hand_over and may complete a paid order.
            var done = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD).post(admin(n, "handover"), "{\"code\":\"" + code + "\"}");
            assertThat(done.status()).as(done.body()).isEqualTo(200);
        }
    }

    // ================================================================== Kitchen

    @Nested
    class Kitchen {

        @Test
        void kitchenStaffAcceptPrepareAndMarkReady() { // 29, 30, 31
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient k = kitchen();
            long n = placeSimple(c);
            var board = k.get("/api/v1/admin/orders");
            assertThat(board.<Boolean>json("$.data.acceptingOrders")).isTrue();
            assertThat(board.<List<String>>json("$.data.orders[*].status")).containsExactly("PLACED");
            var detail = k.get("/api/v1/admin/orders/" + n);
            assertThat(detail.<List<String>>json("$.data.allowedActions")).containsExactly("ACCEPT");
            assertThat(detail.<String>json("$.data.customerPhone")).isEqualTo("+919876543210");

            var accepted = k.post(admin(n, "accept"), null);
            assertThat(accepted.<String>json("$.data.status")).isEqualTo("ACCEPTED");
            assertThat(c.get("/api/v1/customers/me/orders/" + n).<String>json("$.data.timeline[1].state")).isEqualTo("CURRENT");

            var preparing = k.post(admin(n, "start-preparing"), null);
            assertThat(preparing.<String>json("$.data.status")).isEqualTo("PREPARING");

            var ready = k.post(admin(n, "ready"), null);
            assertThat(ready.<String>json("$.data.status")).isEqualTo("READY");
            assertThat(ready.<List<String>>json("$.data.allowedActions")).isEmpty(); // unpaid: kitchen cannot collect or hand over
            assertThat(jdbc.queryForObject("select accepted_at is not null and ready_at is not null from orders", Boolean.class)).isTrue();
            assertThat(auditRows("order.accepted")).hasSize(1);
            assertThat(auditRows("order.ready")).hasSize(1);
        }

        @Test
        void kitchenStaffCannotRejectCollectOrPause() { // 32
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient k = kitchen();
            long n = placeSimple(c);
            assertThat(k.post(admin(n, "reject"), "{\"reason\":\"No\"}").status()).isEqualTo(403);
            assertThat(k.post(admin(n, "payments/counter"), "{\"amount\":160.00}").status()).isEqualTo(403);
            assertThat(k.put("/api/v1/admin/ordering/status", "{\"acceptingOrders\":false}").status()).isEqualTo(403);
            assertThat(jdbc.queryForObject("select status from orders", String.class)).isEqualTo("PLACED");

            ApiClient m = manager();
            assertThat(m.post(admin(n, "reject"), "{\"reason\":\" \"}").status()).isEqualTo(400);
            assertThat(m.post(admin(n, "reject"), "{\"reason\":\"Kitchen closing early\"}").<String>json("$.data.status")).isEqualTo("REJECTED");
            assertThat(m.put("/api/v1/admin/ordering/status", "{\"acceptingOrders\":false}").<Boolean>json("$.data.acceptingOrders")).isFalse();
            assertThat(client().get("/api/v1/public/ordering").<Boolean>json("$.data.acceptingOrders")).isFalse();
            assertThat(auditRows("ordering.paused")).hasSize(1);
        }

        @Test
        void driveInArrivalIsShownOnTheBoard() {
            ApiClient c = loggedInCustomer("9876543210");
            ApiClient m = manager();
            var placed = place(c, key(), order(lines(line(lassi, null, List.of(), 1)), "DRIVE_IN", "PAY_AT_PICKUP", "80.00",
                    ",\"vehicleType\":\"CAR\",\"vehicleNumber\":\"TS02AB1234\""));
            long n = ((Number) placed.json("$.data.orderNumber")).longValue();
            assertThat(c.post("/api/v1/customers/me/orders/" + n + "/arrived", null).errorCode()).isEqualTo("CANNOT_NOTIFY_ARRIVAL");
            moveToReady(m, n);
            var arrived = c.post("/api/v1/customers/me/orders/" + n + "/arrived", null);
            assertThat(arrived.status()).isEqualTo(200);
            assertThat(arrived.<String>json("$.data.pickup.customerArrivedAt")).isNotNull();
            assertThat(m.get("/api/v1/admin/orders").<String>json("$.data.orders[0].customerArrivedAt")).isNotNull();
            assertThat(m.get("/api/v1/admin/orders").<String>json("$.data.orders[0].vehicleNumber")).isEqualTo("TS02AB1234");
        }
    }
}
