package in.caffinogrand.api.web;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** The customer's own orders, bookings, preferences and default address. */
class CustomerActivityApiTest extends WebIntegrationTest {

    @AfterEach
    void cleanActivity() {
        jdbc.execute("TRUNCATE orders, table_bookings, party_hall_bookings CASCADE");
    }

    private UUID customerId(String phone) {
        return jdbc.queryForObject("select c.id from customers c join users u on u.id = c.user_id where u.phone_e164 = ?", UUID.class, phone);
    }

    private void seedOrder(UUID customerId, String key, String total) {
        jdbc.update("""
                insert into orders (id, customer_id, customer_name, customer_phone_e164, fulfilment_type, status, payment_method,
                                    subtotal_amount, total_amount, idempotency_key, placed_at)
                values (?, ?, 'Guest', '+919000000001', 'SELF_PICKUP', 'COMPLETED', 'PAY_AT_PICKUP', ?::numeric, ?::numeric, ?, now())""",
                UUID.nameUUIDFromBytes(key.getBytes()), customerId, total, total, key);
        jdbc.update("""
                insert into order_items (order_id, item_name, diet_type, unit_price, quantity, line_total)
                values (?, 'Veg Biryani', 'VEG', ?::numeric, 1, ?::numeric)""", UUID.nameUUIDFromBytes(key.getBytes()), total, total);
    }

    @Test
    void newCustomersHaveEmptyHistories() {
        ApiClient c = loggedInCustomer("9876543210");
        assertThat(c.get("/api/v1/customers/me/orders").<List<?>>json("$.data")).isEmpty();
        assertThat(c.get("/api/v1/customers/me/bookings").<List<?>>json("$.data.tableBookings")).isEmpty();
        assertThat(c.get("/api/v1/customers/me/bookings").<List<?>>json("$.data.partyHallEnquiries")).isEmpty();
    }

    @Test
    void customersOnlySeeTheirOwnOrdersAndBookings() {
        ApiClient alice = loggedInCustomer("9876543210");
        ApiClient bob = loggedInCustomer("9123456789");
        UUID aliceId = customerId("+919876543210");
        seedOrder(aliceId, "order-a", "199.00");
        jdbc.update("""
                insert into table_bookings (customer_id, guest_name, guest_phone_e164, party_size, starts_at, ends_at, status, source)
                values (?, 'Alice', '+919876543210', 4, now() + interval '1 day', now() + interval '1 day 2 hours', 'CONFIRMED', 'ONLINE')""", aliceId);
        jdbc.update("""
                insert into party_hall_bookings (party_hall_id, customer_id, contact_name, contact_phone_e164, event_type, event_date,
                                                 guest_count, status, source)
                select id, ?, 'Alice', '+919876543210', 'BIRTHDAY', current_date + 30, 60, 'REQUESTED', 'ONLINE' from party_halls""", aliceId);

        var orders = alice.get("/api/v1/customers/me/orders");
        assertThat(orders.<List<?>>json("$.data")).hasSize(1);
        assertThat(orders.<String>json("$.data[0].totalAmount")).isEqualTo("199.00");
        assertThat(orders.<List<String>>json("$.data[0].itemsPreview")).containsExactly("1× Veg Biryani");
        var bookings = alice.get("/api/v1/customers/me/bookings");
        assertThat(bookings.<Integer>json("$.data.tableBookings[0].partySize")).isEqualTo(4);
        assertThat(bookings.<String>json("$.data.partyHallEnquiries[0].eventType")).isEqualTo("BIRTHDAY");

        assertThat(bob.get("/api/v1/customers/me/orders").<List<?>>json("$.data")).isEmpty();
        assertThat(bob.get("/api/v1/customers/me/bookings").<List<?>>json("$.data.tableBookings")).isEmpty();
        assertThat(client().get("/api/v1/customers/me/orders").status()).isEqualTo(401);
    }

    @Test
    void notificationPreferencesDefaultToUpdatesOnAndOffersOff() {
        ApiClient c = loggedInCustomer("9876543210");
        List<Map<String, Object>> prefs = c.get("/api/v1/customers/me/notification-preferences").json("$.data");
        assertThat(prefs).hasSize(9);
        assertThat(prefs).filteredOn(p -> p.get("category").equals("MARKETING")).allSatisfy(p -> assertThat(p.get("enabled")).isEqualTo(false));
        assertThat(prefs).filteredOn(p -> p.get("category").equals("ORDER_UPDATES")).allSatisfy(p -> assertThat(p.get("enabled")).isEqualTo(true));

        var updated = c.put("/api/v1/customers/me/notification-preferences",
                "[{\"channel\":\"WHATSAPP\",\"category\":\"MARKETING\",\"enabled\":true},{\"channel\":\"SMS\",\"category\":\"ORDER_UPDATES\",\"enabled\":false}]");
        List<Map<String, Object>> after = updated.json("$.data");
        assertThat(after).filteredOn(p -> p.get("channel").equals("WHATSAPP") && p.get("category").equals("MARKETING"))
                .singleElement().satisfies(p -> assertThat(p.get("enabled")).isEqualTo(true));
        assertThat(jdbc.queryForObject("select count(*) from customer_notification_preferences", Long.class)).isEqualTo(2);

        assertThat(c.put("/api/v1/customers/me/notification-preferences", "[{\"channel\":\"IN_APP\",\"category\":\"MARKETING\",\"enabled\":true}]")
                .errorCode()).isEqualTo("INVALID_PREFERENCE");
    }

    @Test
    void defaultAddressCanBeChangedOnlyForOwnAddresses() {
        ApiClient alice = loggedInCustomer("9876543210");
        ApiClient bob = loggedInCustomer("9123456789");
        String body = "{\"label\":\"%s\",\"line1\":\"Line\",\"city\":\"Karimnagar\",\"state\":\"Telangana\",\"postalCode\":\"505001\",\"isDefault\":%s}";
        String home = alice.post("/api/v1/customers/me/addresses", body.formatted("Home", "true")).json("$.data.id");
        String work = alice.post("/api/v1/customers/me/addresses", body.formatted("Work", "false")).json("$.data.id");

        assertThat(alice.put("/api/v1/customers/me/addresses/" + work + "/default", "{}").<Boolean>json("$.data.isDefault")).isTrue();
        List<Map<String, Object>> list = alice.get("/api/v1/customers/me/addresses").json("$.data");
        assertThat(list).filteredOn(a -> Boolean.TRUE.equals(a.get("isDefault"))).singleElement()
                .satisfies(a -> assertThat(a.get("id")).isEqualTo(work));
        assertThat(bob.put("/api/v1/customers/me/addresses/" + home + "/default", "{}").status()).isEqualTo(404);
    }
}
