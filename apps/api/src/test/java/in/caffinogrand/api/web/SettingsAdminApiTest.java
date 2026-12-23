package in.caffinogrand.api.web;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 10 settings through the real HTTP stack: what is shown, validation, that saving one section
 * leaves the others alone, stale-save protection, the audit trail, that delivery, cash on delivery
 * and payment credentials cannot be changed, and role enforcement.
 */
class SettingsAdminApiTest extends WebIntegrationTest {

    static final String SETTINGS = "/api/v1/admin/settings";

    @AfterEach
    void restoreSeedState() {
        jdbc.execute("TRUNCATE business_hours, restaurant_tables CASCADE");
        jdbc.update("""
                update restaurant_settings set name = 'Caffino Grand', legal_name = null, gstin = null, address_line1 = null,
                       address_line2 = null, city = 'Karimnagar', state = 'Telangana', postal_code = null, latitude = null,
                       longitude = null, phone_e164 = null, whatsapp_e164 = null, email = null,
                       accepting_orders = false, self_pickup_enabled = true, drive_in_enabled = true, delivery_enabled = false,
                       online_payment_enabled = true, pay_at_pickup_enabled = true, cod_enabled = false,
                       default_prep_time_minutes = null, pickup_slot_interval_minutes = null, max_schedule_days_ahead = null,
                       min_order_amount = null, tax_rate_percent = null, prices_include_tax = null, packaging_charge_type = null,
                       packaging_charge_value = null, refund_policy = null, terms_text = null, privacy_policy = null""");
    }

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

    private static long version(ApiClient staff) {
        return ((Number) staff.get(SETTINGS).json("$.data.version")).longValue();
    }

    private static String profile(long version, String extra) {
        return "{\"version\":" + version + ",\"name\":\"Caffino Grand\"" + extra + "}";
    }

    @Test
    void showsTheSeededStateWithNothingInvented() {
        var view = owner().get(SETTINGS);
        assertThat(view.status()).isEqualTo(200);
        assertThat(view.<Boolean>json("$.data.canEdit")).isTrue();
        assertThat(view.<String>json("$.data.profile.name")).isEqualTo("Caffino Grand");
        assertThat(view.<String>json("$.data.profile.timezone")).isEqualTo("Asia/Kolkata");
        // Unknown business details are null, never a made-up value.
        for (String field : List.of("legalName", "gstin", "addressLine1", "postalCode", "phone", "whatsapp", "email", "latitude")) {
            assertThat(view.<Object>json("$.data.profile." + field)).as(field).isNull();
        }
        assertThat(view.<List<?>>json("$.data.restaurantHours")).isEmpty();
        assertThat(view.<List<?>>json("$.data.orderingHours")).isEmpty();
        assertThat(view.<Boolean>json("$.data.ordering.acceptingOrders")).isFalse();
        assertThat(view.<Boolean>json("$.data.ordering.deliveryEnabled")).isFalse();
        assertThat(view.<Object>json("$.data.ordering.defaultPrepTimeMinutes")).isNull();
        assertThat(view.<Object>json("$.data.charges.taxRatePercent")).isNull();
        // Payments: tests run without a provider, and no credential is ever part of the response.
        assertThat(view.<Boolean>json("$.data.payments.codEnabled")).isFalse();
        assertThat(view.<String>json("$.data.payments.provider")).isEqualTo("NONE");
        assertThat(view.<Boolean>json("$.data.payments.providerConfigured")).isFalse();
        assertThat(view.<Boolean>json("$.data.payments.onlinePaymentLive")).isFalse();
        assertThat(view.<Boolean>json("$.data.payments.livePaymentsApproved")).isFalse();
        assertThat(view.body().toLowerCase()).doesNotContain("secret").doesNotContain("keyid").doesNotContain("rzp_");
        assertThat(view.<Boolean>json("$.data.tableBooking.openToCustomers")).isFalse();
        assertThat(view.<List<?>>json("$.data.tableBooking.missing")).isNotEmpty();
        assertThat(view.<Boolean>json("$.data.partyHall.openToCustomers")).isFalse();
        assertThat(view.<Boolean>json("$.data.channels.inApp")).isTrue();
        assertThat(view.<Boolean>json("$.data.channels.sms")).isFalse();
        assertThat(view.<Boolean>json("$.data.channels.email")).isFalse();
    }

    @Test
    void profileIsSavedValidatedAndPublishedOnTheWebsite() {
        ApiClient owner = owner();
        var saved = owner.put(SETTINGS + "/profile", profile(version(owner),
                ",\"legalName\":\" Test Foods Pvt Ltd \",\"gstin\":\"36ABCDE1234F1Z5\",\"addressLine1\":\"1 Test Road\",\"city\":\"Karimnagar\","
                        + "\"state\":\"Telangana\",\"postalCode\":\"505001\",\"phone\":\"+919876543210\",\"whatsapp\":\"\",\"email\":\"hello@example.test\","
                        + "\"latitude\":18.438600,\"longitude\":79.128800"));
        assertThat(saved.status()).as(saved.body()).isEqualTo(200);
        assertThat(saved.<String>json("$.data.profile.legalName")).isEqualTo("Test Foods Pvt Ltd");
        assertThat(saved.<String>json("$.data.profile.gstin")).isEqualTo("36ABCDE1234F1Z5");
        assertThat(saved.<Object>json("$.data.profile.whatsapp")).isNull(); // empty = not set
        assertThat(saved.<String>json("$.data.profile.latitude")).isEqualTo("18.438600");

        var site = client().get("/api/v1/public/restaurant");
        assertThat(site.<String>json("$.data.phone")).isEqualTo("+919876543210");
        assertThat(site.<String>json("$.data.address.postalCode")).isEqualTo("505001");

        long v = version(owner);
        Map<String, String> invalid = Map.of(
                "gstin", "\"gstin\":\"NOTAGSTIN\"",
                "postalCode", "\"postalCode\":\"5050\"",
                "phone", "\"phone\":\"9876543210\"",
                "whatsapp", "\"whatsapp\":\"+91 98765\"",
                "email", "\"email\":\"not-an-email\"",
                "latitude", "\"latitude\":91,\"longitude\":79");
        invalid.forEach((field, json) -> {
            var res = owner.put(SETTINGS + "/profile", profile(v, "," + json));
            assertThat(res.status()).as(field).isEqualTo(400);
            assertThat(res.<List<String>>json("$.error.fields[*].field")).as(field).contains(field);
        });
        assertThat(owner.put(SETTINGS + "/profile", "{\"version\":" + v + ",\"name\":\" \"}").errorCode()).isEqualTo("VALIDATION_FAILED");
        assertThat(owner.put(SETTINGS + "/profile", profile(v, ",\"latitude\":18.4")).<String>json("$.error.fields[0].field")).isEqualTo("longitude");
        // Nothing changed after the failures.
        assertThat(jdbc.queryForObject("select gstin from restaurant_settings", String.class)).isEqualTo("36ABCDE1234F1Z5");
    }

    @Test
    void hoursSupportSeveralWindowsAndOvernightAndRejectInvalidRanges() {
        ApiClient owner = owner();
        var saved = owner.put(SETTINGS + "/hours/restaurant", "{\"version\":" + version(owner) + ",\"windows\":["
                + "{\"dayOfWeek\":5,\"opensAt\":\"18:00\",\"closesAt\":\"01:00\",\"closesNextDay\":true},"
                + "{\"dayOfWeek\":5,\"opensAt\":\"11:00\",\"closesAt\":\"15:00\",\"closesNextDay\":false},"
                + "{\"dayOfWeek\":6,\"opensAt\":\"11:00\",\"closesAt\":\"23:00\",\"closesNextDay\":false}]}");
        assertThat(saved.status()).as(saved.body()).isEqualTo(200);
        List<Map<String, Object>> windows = saved.json("$.data.restaurantHours");
        assertThat(windows).extracting(w -> w.get("dayOfWeek") + " " + w.get("opensAt") + "-" + w.get("closesAt") + " " + w.get("closesNextDay"))
                .containsExactly("5 11:00:00-15:00:00 false", "5 18:00:00-01:00:00 true", "6 11:00:00-23:00:00 false");
        assertThat(client().get("/api/v1/public/restaurant").<List<?>>json("$.data.openingHours")).hasSize(3);

        // Ordering hours are separate and do not change the restaurant hours.
        var ordering = owner.put(SETTINGS + "/hours/ordering", "{\"version\":" + version(owner)
                + ",\"windows\":[{\"dayOfWeek\":1,\"opensAt\":\"10:00\",\"closesAt\":\"22:00\",\"closesNextDay\":false}]}");
        assertThat(ordering.<List<?>>json("$.data.orderingHours")).hasSize(1);
        assertThat(ordering.<List<?>>json("$.data.restaurantHours")).hasSize(3);

        long v = version(owner);
        String[] invalid = {
                "[{\"dayOfWeek\":1,\"opensAt\":\"22:00\",\"closesAt\":\"10:00\",\"closesNextDay\":false}]",                     // closes before it opens
                "[{\"dayOfWeek\":1,\"opensAt\":\"10:00\",\"closesAt\":\"10:00\",\"closesNextDay\":false}]",                     // zero length
                "[{\"dayOfWeek\":1,\"opensAt\":\"10:00\",\"closesAt\":\"12:00\",\"closesNextDay\":true}]",                      // "overnight" that is not
                "[{\"dayOfWeek\":1,\"opensAt\":\"10:00\",\"closesAt\":\"15:00\",\"closesNextDay\":false},"
                        + "{\"dayOfWeek\":1,\"opensAt\":\"14:00\",\"closesAt\":\"20:00\",\"closesNextDay\":false}]",            // overlap
                "[{\"dayOfWeek\":7,\"opensAt\":\"18:00\",\"closesAt\":\"02:00\",\"closesNextDay\":true},"
                        + "{\"dayOfWeek\":1,\"opensAt\":\"01:00\",\"closesAt\":\"10:00\",\"closesNextDay\":false}]",            // overnight into Monday
                "[{\"dayOfWeek\":8,\"opensAt\":\"10:00\",\"closesAt\":\"12:00\",\"closesNextDay\":false}]",                     // no such day
                "[{\"dayOfWeek\":1,\"opensAt\":\"25:00\",\"closesAt\":\"12:00\",\"closesNextDay\":false}]"};                    // no such time
        for (String body : invalid) {
            var res = owner.put(SETTINGS + "/hours/restaurant", "{\"version\":" + v + ",\"windows\":" + body + "}");
            assertThat(res.status()).as(body).isEqualTo(400);
        }
        assertThat(jdbc.queryForObject("select count(*) from business_hours where service = 'RESTAURANT'", Long.class)).isEqualTo(3);

        // Table booking and party hall hours belong to their own screens and cannot be replaced from here.
        jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('TABLE_BOOKING', 5, '12:00', '22:00')");
        for (String service : List.of("table-booking", "TABLE_BOOKING", "party_hall")) {
            assertThat(owner.put(SETTINGS + "/hours/" + service, "{\"version\":" + v + ",\"windows\":[]}").errorCode()).isEqualTo("HOURS_NOT_EDITABLE_HERE");
        }
        assertThat(owner.put(SETTINGS + "/hours/breakfast", "{\"version\":" + v + ",\"windows\":[]}").status()).isEqualTo(404);
        assertThat(jdbc.queryForObject("select count(*) from business_hours where service = 'TABLE_BOOKING'", Long.class)).isEqualTo(1);

        // An empty list clears the hours ("not set").
        assertThat(owner.put(SETTINGS + "/hours/ordering", "{\"version\":" + version(owner) + ",\"windows\":[]}").<List<?>>json("$.data.orderingHours")).isEmpty();
    }

    @Test
    void savingOneSectionLeavesEveryOtherSettingAlone() {
        jdbc.update("""
                update restaurant_settings set table_booking_enabled = true, table_booking_duration_minutes = 90, max_guests_per_booking = 10,
                       hall_hold_hours = 48, refund_policy = 'Existing refund text', default_prep_time_minutes = 25""");
        jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('TABLE_BOOKING', 5, '12:00', '22:00')");
        ApiClient owner = owner();
        String before = jdbc.queryForObject("""
                select concat_ws('|', table_booking_enabled, table_booking_duration_minutes, max_guests_per_booking, hall_hold_hours,
                                 refund_policy, default_prep_time_minutes, accepting_orders, online_payment_enabled, delivery_enabled, cod_enabled)
                  from restaurant_settings""", String.class);

        assertThat(owner.put(SETTINGS + "/profile", profile(version(owner), ",\"phone\":\"+919876543210\"")).status()).isEqualTo(200);
        assertThat(owner.put(SETTINGS + "/charges", "{\"version\":" + version(owner)
                + ",\"taxRatePercent\":\"5\",\"pricesIncludeTax\":false,\"packagingChargeType\":\"FLAT_PER_ORDER\",\"packagingChargeValue\":\"10\"}").status()).isEqualTo(200);

        assertThat(jdbc.queryForObject("""
                select concat_ws('|', table_booking_enabled, table_booking_duration_minutes, max_guests_per_booking, hall_hold_hours,
                                 refund_policy, default_prep_time_minutes, accepting_orders, online_payment_enabled, delivery_enabled, cod_enabled)
                  from restaurant_settings""", String.class)).isEqualTo(before);
        assertThat(jdbc.queryForObject("select opens_at::text || '-' || closes_at::text from business_hours where service = 'TABLE_BOOKING' and day_of_week = 5",
                String.class)).isEqualTo("12:00:00-22:00:00");
    }

    @Test
    void orderingOptionsAreValidatedAndDeliveryCannotBeEnabled() {
        ApiClient owner = owner();
        String base = "\"selfPickupEnabled\":true,\"driveInEnabled\":false,\"defaultPrepTimeMinutes\":20,\"pickupSlotIntervalMinutes\":15,"
                + "\"maxScheduleDaysAhead\":2,\"minOrderAmount\":\"150\"";
        // Extra fields a browser might send (delivery, COD) are not part of the request and change nothing.
        var saved = owner.put(SETTINGS + "/ordering", "{\"version\":" + version(owner) + ",\"acceptingOrders\":false," + base
                + ",\"deliveryEnabled\":true,\"codEnabled\":true}");
        assertThat(saved.status()).as(saved.body()).isEqualTo(200);
        assertThat(saved.<Boolean>json("$.data.ordering.driveInEnabled")).isFalse();
        assertThat(saved.<Integer>json("$.data.ordering.defaultPrepTimeMinutes")).isEqualTo(20);
        assertThat(saved.<String>json("$.data.ordering.minOrderAmount")).isEqualTo("150.00");
        assertThat(saved.<Boolean>json("$.data.ordering.deliveryEnabled")).isFalse();
        assertThat(saved.<Boolean>json("$.data.payments.codEnabled")).isFalse();
        assertThat(jdbc.queryForObject("select delivery_enabled or cod_enabled from restaurant_settings", Boolean.class)).isFalse();
        // The website's ordering options follow the saved values.
        assertThat(client().get("/api/v1/public/restaurant").<Boolean>json("$.data.ordering.driveIn")).isFalse();

        long v = version(owner);
        assertThat(owner.put(SETTINGS + "/ordering", "{\"version\":" + v + ",\"acceptingOrders\":true,\"selfPickupEnabled\":false,\"driveInEnabled\":false}")
                .<String>json("$.error.fields[0].field")).isEqualTo("selfPickupEnabled");
        for (String bad : List.of("\"defaultPrepTimeMinutes\":0", "\"pickupSlotIntervalMinutes\":2", "\"maxScheduleDaysAhead\":-1", "\"minOrderAmount\":\"12.345\"",
                "\"minOrderAmount\":\"-5\"")) {
            var res = owner.put(SETTINGS + "/ordering", "{\"version\":" + v + ",\"acceptingOrders\":false,\"selfPickupEnabled\":true,\"driveInEnabled\":true," + bad + "}");
            assertThat(res.errorCode()).as(bad).isEqualTo("VALIDATION_FAILED");
        }
        // Empty optional values are stored as "not set".
        var cleared = owner.put(SETTINGS + "/ordering", "{\"version\":" + v + ",\"acceptingOrders\":false,\"selfPickupEnabled\":true,\"driveInEnabled\":true,\"minOrderAmount\":\"\"}");
        assertThat(cleared.<Object>json("$.data.ordering.minOrderAmount")).isNull();
        assertThat(cleared.<Object>json("$.data.ordering.defaultPrepTimeMinutes")).isNull();
        assertThat(cleared.<Boolean>json("$.data.ordering.acceptingOrders")).isFalse(); // never switched on by a save that did not ask for it
    }

    @Test
    void chargesAndPaymentSwitchesAreValidated() {
        ApiClient owner = owner();
        long v = version(owner);
        assertThat(owner.put(SETTINGS + "/charges", "{\"version\":" + v + ",\"taxRatePercent\":\"101\",\"pricesIncludeTax\":false}")
                .<String>json("$.error.fields[0].field")).isEqualTo("taxRatePercent");
        assertThat(owner.put(SETTINGS + "/charges", "{\"version\":" + v + ",\"taxRatePercent\":\"5\"}")
                .<String>json("$.error.fields[0].field")).isEqualTo("pricesIncludeTax");
        assertThat(owner.put(SETTINGS + "/charges", "{\"version\":" + v + ",\"packagingChargeType\":\"PER_ITEM\"}")
                .<String>json("$.error.fields[0].field")).isEqualTo("packagingChargeValue");
        assertThat(owner.put(SETTINGS + "/charges", "{\"version\":" + v + ",\"packagingChargeType\":\"PER_KILO\"}").errorCode()).isEqualTo("VALIDATION_FAILED");

        var charges = owner.put(SETTINGS + "/charges", "{\"version\":" + v + ",\"taxRatePercent\":\"12.5\",\"pricesIncludeTax\":true,"
                + "\"packagingChargeType\":\"PER_ITEM\",\"packagingChargeValue\":\"5.5\"}");
        assertThat(charges.status()).as(charges.body()).isEqualTo(200);
        assertThat(charges.<String>json("$.data.charges.taxRatePercent")).isEqualTo("12.50");
        assertThat(charges.<String>json("$.data.charges.packagingChargeValue")).isEqualTo("5.50");

        // Payment switches: both off is refused while ordering is on; credentials are not part of the request.
        jdbc.update("update restaurant_settings set accepting_orders = true");
        long v2 = version(owner);
        assertThat(owner.put(SETTINGS + "/payments", "{\"version\":" + v2 + ",\"onlinePaymentEnabled\":false,\"payAtPickupEnabled\":false}")
                .<String>json("$.error.fields[0].field")).isEqualTo("payAtPickupEnabled");
        var payments = owner.put(SETTINGS + "/payments", "{\"version\":" + v2 + ",\"onlinePaymentEnabled\":false,\"payAtPickupEnabled\":true,"
                + "\"keyId\":\"rzp_live_x\",\"keySecret\":\"x\",\"codEnabled\":true,\"livePaymentsApproved\":true}");
        assertThat(payments.status()).isEqualTo(200);
        assertThat(payments.<Boolean>json("$.data.payments.onlinePaymentEnabled")).isFalse();
        assertThat(payments.<Boolean>json("$.data.payments.codEnabled")).isFalse();
        assertThat(payments.<Boolean>json("$.data.payments.livePaymentsApproved")).isFalse();
        assertThat(payments.<String>json("$.data.payments.provider")).isEqualTo("NONE");
        assertThat(jdbc.queryForObject("select accepting_orders from restaurant_settings", Boolean.class)).isTrue(); // untouched
    }

    @Test
    void aStaleSaveIsRefusedInsteadOfOverwriting() {
        ApiClient owner = owner();
        long stale = version(owner);
        assertThat(owner.put(SETTINGS + "/profile", profile(stale, ",\"phone\":\"+919876543210\"")).status()).isEqualTo(200);
        var second = owner.put(SETTINGS + "/profile", profile(stale, ",\"phone\":\"+919000000000\""));
        assertThat(second.status()).isEqualTo(409);
        assertThat(second.errorCode()).isEqualTo("CONCURRENT_UPDATE");
        assertThat(jdbc.queryForObject("select phone_e164 from restaurant_settings", String.class)).isEqualTo("+919876543210");
        // Changing the hours also moves the version on.
        long v = version(owner);
        owner.put(SETTINGS + "/hours/restaurant", "{\"version\":" + v + ",\"windows\":[{\"dayOfWeek\":1,\"opensAt\":\"10:00\",\"closesAt\":\"22:00\",\"closesNextDay\":false}]}");
        assertThat(owner.put(SETTINGS + "/policies", "{\"version\":" + v + ",\"refundPolicy\":\"x\"}").errorCode()).isEqualTo("CONCURRENT_UPDATE");
        assertThat(owner.put(SETTINGS + "/profile", "{\"name\":\"Caffino Grand\"}").errorCode()).isEqualTo("VALIDATION_FAILED"); // version is required
    }

    @Test
    void policiesAreSavedAndPublishedAndChangesAreAuditedWithoutTheirText() {
        ApiClient owner = owner();
        var saved = owner.put(SETTINGS + "/policies", "{\"version\":" + version(owner)
                + ",\"refundPolicy\":\"Refunds within 5 working days.\",\"termsText\":\"\",\"privacyPolicy\":null}");
        assertThat(saved.status()).isEqualTo(200);
        assertThat(saved.<String>json("$.data.policies.refundPolicy")).isEqualTo("Refunds within 5 working days.");
        assertThat(saved.<Object>json("$.data.policies.termsText")).isNull();
        assertThat(client().get("/api/v1/public/restaurant").<String>json("$.data.policies.refund")).isEqualTo("Refunds within 5 working days.");

        var audit = auditRows("settings.policies_updated");
        assertThat(audit).hasSize(1);
        assertThat(audit.getFirst().get("after_state").toString()).contains("\"refundPolicySet\": true").doesNotContain("working days");
        assertThat(audit.getFirst().get("actor_type")).isEqualTo("STAFF");

        owner.put(SETTINGS + "/profile", profile(version(owner), ",\"phone\":\"+919876543210\""));
        owner.put(SETTINGS + "/profile", profile(version(owner), ",\"phone\":\"+919876543210\"")); // no change, no entry
        var profile = auditRows("settings.profile_updated");
        assertThat(profile).hasSize(1);
        assertThat(profile.getFirst().get("before_state").toString()).contains("\"phone\": null");
        assertThat(profile.getFirst().get("after_state").toString()).contains("\"phone\": \"+919876543210\"");

        owner.put(SETTINGS + "/hours/restaurant", "{\"version\":" + version(owner)
                + ",\"windows\":[{\"dayOfWeek\":1,\"opensAt\":\"10:00\",\"closesAt\":\"22:00\",\"closesNextDay\":false}]}");
        assertThat(auditRows("settings.hours_updated")).hasSize(1);
    }

    @Test
    void onlyTheOwnerCanChangeSettings() {
        ApiClient manager = manager();
        var view = manager.get(SETTINGS);
        assertThat(view.status()).isEqualTo(200);                       // managers may look (settings.view)
        assertThat(view.<Boolean>json("$.data.canEdit")).isFalse();
        long v = ((Number) view.json("$.data.version")).longValue();
        Map<String, String> changes = Map.of(
                "/profile", profile(v, ",\"phone\":\"+919876543210\""),
                "/hours/restaurant", "{\"version\":" + v + ",\"windows\":[]}",
                "/ordering", "{\"version\":" + v + ",\"acceptingOrders\":true,\"selfPickupEnabled\":true,\"driveInEnabled\":true}",
                "/charges", "{\"version\":" + v + ",\"taxRatePercent\":\"5\",\"pricesIncludeTax\":false}",
                "/payments", "{\"version\":" + v + ",\"onlinePaymentEnabled\":false,\"payAtPickupEnabled\":true}",
                "/policies", "{\"version\":" + v + ",\"refundPolicy\":\"x\"}");
        changes.forEach((path, body) -> assertThat(manager.put(SETTINGS + path, body).status()).as("manager " + path).isEqualTo(403));

        ApiClient kitchen = kitchen();
        assertThat(kitchen.get(SETTINGS).status()).isEqualTo(403);
        changes.forEach((path, body) -> assertThat(kitchen.put(SETTINGS + path, body).status()).as("kitchen " + path).isEqualTo(403));

        assertThat(loggedInCustomer("9876543210").get(SETTINGS).status()).isEqualTo(403);
        assertThat(client().get(SETTINGS).status()).isEqualTo(401);
        assertThat(jdbc.queryForObject("select accepting_orders from restaurant_settings", Boolean.class)).isFalse();
        assertThat(jdbc.queryForObject("select count(*) from audit_logs where action like 'settings.%'", Long.class)).isZero();
    }
}
