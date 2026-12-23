package in.caffinogrand.api.database;

import in.caffinogrand.api.settings.domain.RestaurantSettings;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import in.caffinogrand.api.support.DatabaseIntegrationTest;
import in.caffinogrand.api.users.repository.RoleRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Test 10: migrations run on a fresh database and leave the expected schema and seed data. */
class MigrationTest extends DatabaseIntegrationTest {

    private static final List<String> EXPECTED_TABLES = List.of(
            "audit_logs", "booking_payments", "business_hours", "coupon_redemptions", "coupon_targets", "coupons",
            "customer_addresses", "customer_announcements", "customer_inapp_preferences", "customer_notification_preferences",
            "customer_notification_topics", "customers", "food_categories",
            "menu_customizations", "menu_item_availability", "menu_items", "notifications",
            "order_item_customizations", "order_items", "order_status_history", "orders",
            "party_hall_booking_history", "party_hall_bookings", "party_hall_packages", "party_halls",
            "payment_reconciliation_reports", "payment_transactions", "payment_webhook_events", "payments", "permissions", "pickup_details",
            "refunds", "restaurant_settings", "restaurant_tables", "reviews", "role_permissions", "roles",
            "staff", "staff_notification_preferences", "table_booking_history", "table_booking_tables", "table_bookings", "user_roles",
            "users", "verification_codes");

    @Autowired
    RoleRepository roles;
    @Autowired
    RestaurantSettingsRepository settings;

    @Test
    void allMigrationsAppliedSuccessfullyInOrder() {
        List<Map<String, Object>> history = jdbc.queryForList(
                "select version, success from flyway_schema_history where version is not null order by installed_rank");
        assertThat(history).extracting(r -> r.get("version"))
                .containsExactly("1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19");
        assertThat(history).allSatisfy(r -> assertThat(r.get("success")).isEqualTo(true));
    }

    @Test
    void v11OrderingConstraintsHold() {
        // Additive columns exist with safe defaults and checks.
        assertThat(jdbc.queryForList("""
                select table_name || '.' || column_name from information_schema.columns
                 where (table_name = 'orders' and column_name = 'checkout_fingerprint')
                    or (table_name = 'pickup_details' and column_name in ('vehicle_type', 'handover_failed_attempts'))""", String.class))
                .containsExactlyInAnyOrder("orders.checkout_fingerprint", "pickup_details.vehicle_type", "pickup_details.handover_failed_attempts");
        assertThat(jdbc.queryForList("""
                select conname from pg_constraint
                 where conname in ('ck_orders_fingerprint', 'ck_pd_vehicle_type', 'ck_pd_handover_attempts', 'ck_pd_handover_by')""", String.class))
                .hasSize(4);
    }

    @Test
    void v12PartyHallConstraintsHold() {
        assertThat(jdbc.queryForList("""
                select table_name || '.' || column_name from information_schema.columns
                 where (table_name = 'restaurant_settings' and column_name = 'hall_hold_hours')
                    or (table_name = 'party_hall_bookings' and column_name in ('quotation_note', 'hold_expires_at', 'held_by_user_id'))""", String.class))
                .containsExactlyInAnyOrder("restaurant_settings.hall_hold_hours", "party_hall_bookings.quotation_note",
                        "party_hall_bookings.hold_expires_at", "party_hall_bookings.held_by_user_id");
        assertThat(jdbc.queryForList("""
                select conname from pg_constraint
                 where conname in ('ck_rs_hall_hold_hours', 'ck_phb_advance_within_quote', 'ck_phb_confirm_paid')""", String.class))
                .hasSize(3);
        assertThat(settings.findSingleton().orElseThrow().getHallHoldHours()).isNull();
    }

    @Test
    void v16StaffNotificationsAndReportIndexesAreAdditive() {
        // Additive only: one nullable column, one new table, six indexes. Nothing existing was changed.
        assertThat(jdbc.queryForObject("""
                select is_nullable from information_schema.columns
                 where table_name = 'notifications' and column_name = 'dedupe_key'""", String.class)).isEqualTo("YES");
        assertThat(jdbc.queryForList("""
                select indexname from pg_indexes
                 where indexname in ('ux_notif_dedupe', 'ix_notif_inbox_unread', 'ix_orders_placed', 'ix_payments_captured', 'ix_refunds_processed')
                 order by indexname""", String.class))
                .containsExactly("ix_notif_inbox_unread", "ix_orders_placed", "ix_payments_captured", "ix_refunds_processed", "ux_notif_dedupe");
        assertThat(jdbc.queryForList("""
                select conname from pg_constraint where conname in ('ux_snp_user_topic', 'ck_snp_topic')""", String.class)).hasSize(2);
        // No staff preference is seeded: every topic is on until a staff member switches it off.
        assertThat(jdbc.queryForObject("select count(*) from staff_notification_preferences", Long.class)).isZero();

        // The database itself refuses a second notification for the same person and event, and an unknown topic.
        java.util.UUID user = inTx(() -> newStaffUser("dedupe@caffino.test").getId());
        String insert = """
                insert into notifications (user_id, channel, recipient, template_code, category, status, dedupe_key)
                values (?, 'IN_APP', 'staff', 'order.placed', 'STAFF_ALERT', 'SENT', ?)""";
        jdbc.update(insert, user, "order.placed:1");
        jdbc.update(insert, user, "order.placed:2");
        assertViolates("ux_notif_dedupe", () -> jdbc.update(insert, user, "order.placed:1"));
        // Rows without a key (the SMS / email outbox) are not restricted.
        jdbc.update(insert, user, null);
        jdbc.update(insert, user, null);
        assertViolates("ck_snp_topic", () -> jdbc.update(
                "insert into staff_notification_preferences (user_id, topic, enabled) values (?, 'GOSSIP', true)", user));
    }

    @Test
    void schemaContainsExactlyTheExpectedTables() {
        List<String> tables = jdbc.queryForList("""
                select table_name from information_schema.tables
                 where table_schema = 'public' and table_type = 'BASE TABLE'
                   and table_name <> 'flyway_schema_history'
                 order by table_name""", String.class);
        assertThat(tables).containsExactlyElementsOf(EXPECTED_TABLES);
    }

    @Test
    void requiredExtensionsAndExclusionConstraintsExist() {
        assertThat(jdbc.queryForList("select extname from pg_extension", String.class))
                .contains("btree_gist", "citext");
        assertThat(jdbc.queryForList("select conname from pg_constraint where contype = 'x' order by 1", String.class))
                .containsExactly("ex_phb_no_overlap", "ex_tbt_no_overlap");
    }

    @Test
    void seedsRolesAndPermissionsButNoCredentials() {
        assertThat(jdbc.queryForList("select code from roles order by code", String.class))
                .containsExactly("CUSTOMER", "KITCHEN_STAFF", "MANAGER", "OWNER");
        assertThat(roles.findPermissionCodes("KITCHEN_STAFF"))
                .containsExactly("orders.accept", "orders.hand_over", "orders.prepare", "orders.view");
        assertThat(roles.findPermissionCodes("MANAGER"))
                .doesNotContain("staff.manage", "settings.manage", "audit.view")
                .contains("orders.reject", "party_hall.record_payment");
        assertThat(roles.findPermissionCodes("OWNER"))
                .contains("staff.manage", "settings.manage", "audit.view")
                .noneMatch(code -> code.startsWith("customer."));
        assertThat(jdbc.queryForObject("select count(*) from users", Long.class)).isZero();
    }

    @Test
    void seedsOnlyConfirmedRestaurantFactsAndLeavesUnknownsUnset() {
        RestaurantSettings s = settings.findSingleton().orElseThrow();
        assertThat(s.getName()).isEqualTo("Caffino Grand");
        assertThat(s.getCity()).isEqualTo("Karimnagar");
        assertThat(s.getState()).isEqualTo("Telangana");
        assertThat(s.getCurrency()).isEqualTo("INR");
        assertThat(s.isSelfPickupEnabled()).isTrue();
        assertThat(s.isDriveInEnabled()).isTrue();
        assertThat(s.isDeliveryEnabled()).isFalse();
        assertThat(s.isCodEnabled()).isFalse();
        assertThat(s.isAcceptingOrders()).isFalse();
        // Never invented:
        assertThat(s.getTaxRatePercent()).isNull();
        assertThat(s.getPhoneE164()).isNull();
        assertThat(s.getAddressLine1()).isNull();
        assertThat(s.getTableBookingDurationMinutes()).isNull();
        assertThat(s.getHallAdvanceType()).isNull();
        assertThat(s.getRefundPolicy()).isNull();

        assertThat(jdbc.queryForObject("select count(*) from party_halls", Long.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject(
                "select count(*) from party_halls where max_guests is null and price_per_person is null", Long.class)).isEqualTo(1);
        for (String table : List.of("menu_items", "food_categories", "business_hours", "restaurant_tables", "coupons", "orders")) {
            assertThat(jdbc.queryForObject("select count(*) from " + table, Long.class)).as(table).isZero();
        }
    }

    @Test
    void restaurantSettingsIsASingleton() {
        assertViolates("ux_restaurant_settings_singleton",
                () -> jdbc.update("insert into restaurant_settings (name) values ('Second')"));
    }
}
