package in.caffinogrand.api.web;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.BusinessFixtures;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 10 reports and the live dashboard through the real HTTP stack, against PostgreSQL.
 *
 * <p>The report tests use two fixed business days in India time (5 and 6 October 2026) with rows placed
 * exactly on the midnight boundary, so the figures are checked to the paisa and the time zone to the
 * second. The dashboard tests use the real "today" with rows on today's first instant and on the last
 * second of yesterday.
 */
class ReportsApiTest extends WebIntegrationTest {

    static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    static final String REPORTS = "/api/v1/admin/reports";
    static final String DASHBOARD = "/api/v1/admin/dashboard";
    /** 5 October 2026, 00:00:00 India time. */
    static final Instant A = Instant.parse("2026-10-04T18:30:00Z");
    /** 6 October 2026, 00:00:00 India time. */
    static final Instant B = Instant.parse("2026-10-05T18:30:00Z");
    static final String DAY_A = "range=CUSTOM&from=2026-10-05&to=2026-10-05";
    static final String BOTH_DAYS = "range=CUSTOM&from=2026-10-05&to=2026-10-06";

    BusinessFixtures fx;
    UUID customer, cashier, thali, lassi;

    @BeforeEach
    void base() {
        fx = new BusinessFixtures(jdbc);
        cashier = fx.staffUser("fixture-cashier@caffino.test");
        customer = fx.customer("+919876543210", "Asha Rao", A.minusSeconds(86_400));
        UUID category = fx.category("Fixture Dishes");
        thali = fx.dish(category, "Fixture Thali", "200.00");
        lassi = fx.dish(category, "Fixture Lassi", "100.00");
        fx.dish(category, "Fixture Unsold", "50.00");
    }

    @AfterEach
    void clean() {
        jdbc.execute("""
                TRUNCATE booking_payments, refunds, payment_transactions, payments, orders, table_bookings, party_hall_bookings,
                         payment_reconciliation_reports, menu_items, food_categories CASCADE""");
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

    private void grantKitchen(String... permissions) {
        for (String p : permissions) {
            jdbc.update("""
                    insert into role_permissions (role_id, permission_id)
                    select r.id, p.id from roles r, permissions p where r.code = 'KITCHEN_STAFF' and p.code = ?""", p);
        }
    }

    private void revokeKitchen(String... permissions) {
        for (String p : permissions) {
            jdbc.update("""
                    delete from role_permissions where role_id = (select id from roles where code = 'KITCHEN_STAFF')
                       and permission_id = (select id from permissions where code = ?)""", p);
        }
    }

    /** Two business days of orders, payments, refunds, bookings and enquiries (see the expectations below). */
    private void seedTwoDays() {
        // The last second of 4 October: belongs to the day before day A.
        UUID before = fx.order(customer, A.minusSeconds(1), "COMPLETED", "SELF_PICKUP", "PAY_AT_PICKUP", lassi, "Fixture Lassi", "100.00", 1, "0");
        fx.orderPayment(before, "CASH", "CAPTURED", "100.00", "0", A.minusSeconds(1), cashier);

        // Day A.
        UUID o2 = fx.order(customer, A, "COMPLETED", "SELF_PICKUP", "PAY_AT_PICKUP", thali, "Fixture Thali", "200.00", 2, "0");       // first instant of the day
        fx.orderPayment(o2, "CASH", "CAPTURED", "400.00", "0", A.plusSeconds(60), cashier);
        UUID o3 = fx.order(customer, A.plusSeconds(36_000), "COMPLETED", "DRIVE_IN", "ONLINE", thali, "Fixture Thali", "200.00", 3, "50.00");
        UUID p3 = fx.orderPayment(o3, "RAZORPAY", "PARTIALLY_REFUNDED", "550.00", "150.00", A.plusSeconds(36_100), null);
        fx.refund(p3, "150.00", "PROCESSED", B.plusSeconds(40_000));                                                                 // refunded the next day
        fx.order(customer, A.plusSeconds(40_000), "PLACED", "SELF_PICKUP", "PAY_AT_PICKUP", thali, "Fixture Thali", "200.00", 1, "0"); // unpaid, in progress
        UUID o5 = fx.order(customer, A.plusSeconds(41_000), "CANCELLED", "SELF_PICKUP", "ONLINE", thali, "Fixture Thali", "200.00", 1, "0");
        fx.orderPayment(o5, "RAZORPAY", "FAILED", "200.00", "0", A.plusSeconds(41_100), null);
        UUID o6 = fx.order(customer, A.plusSeconds(42_000), "PENDING_PAYMENT", "SELF_PICKUP", "ONLINE", thali, "Fixture Thali", "200.00", 1, "0");
        fx.orderPayment(o6, "RAZORPAY", "CREATED", "200.00", "0", A.plusSeconds(42_010), null);                                      // never paid: not an order
        UUID o7 = fx.order(customer, A.plusSeconds(43_000), "REJECTED", "SELF_PICKUP", "ONLINE", thali, "Fixture Thali", "300.00", 1, "0");
        UUID p7 = fx.orderPayment(o7, "RAZORPAY", "REFUNDED", "300.00", "300.00", A.plusSeconds(43_100), null);
        fx.refund(p7, "300.00", "PROCESSED", A.plusSeconds(44_000));                                                                 // refunded the same day
        fx.refund(p7, "300.00", "FAILED", A.plusSeconds(43_500));                                                                    // a failed attempt is not a refund

        // Day B, first instant.
        UUID o8 = fx.order(customer, B, "COMPLETED", "SELF_PICKUP", "PAY_AT_PICKUP", lassi, "Fixture Lassi", "80.00", 1, "0");
        fx.orderPayment(o8, "CASH", "CAPTURED", "80.00", "0", B.plusSeconds(30), cashier);

        // Table bookings (by booking date).
        fx.tableBooking(customer, "+919876543210", A.plusSeconds(43_200), 4, "CONFIRMED", A.minusSeconds(86_400));
        fx.tableBooking(customer, "+919876543211", A.plusSeconds(46_800), 2, "COMPLETED", A.minusSeconds(86_400));
        fx.tableBooking(customer, "+919876543212", A.plusSeconds(50_400), 6, "CANCELLED", A.minusSeconds(86_400));
        fx.tableBooking(customer, "+919876543213", A.plusSeconds(54_000), 3, "PENDING_APPROVAL", A.minusSeconds(86_400));
        fx.tableBooking(customer, "+919876543214", B.plusSeconds(43_200), 5, "CONFIRMED", A);

        // Party hall enquiries (by the day they were received).
        fx.hallEnquiry(customer, "+919876543210", LocalDate.of(2026, 12, 20), 80, "REQUESTED", null, A.plusSeconds(1000));
        UUID quoted = fx.hallEnquiry(customer, "+919876543210", LocalDate.of(2026, 12, 21), 60, "QUOTED", "40000.00", A.plusSeconds(2000));
        fx.hallPaymentReceived(quoted, "ADVANCE", "UPI_MANUAL", "10000.00", A.plusSeconds(3000), cashier);
        fx.hallEnquiry(customer, "+919876543210", LocalDate.of(2026, 12, 22), 40, "CANCELLED", null, A.plusSeconds(4000));
        fx.hallEnquiry(customer, "+919876543210", LocalDate.of(2026, 12, 23), 50, "REQUESTED", null, B.plusSeconds(1000));
    }

    // ================================================================== reports

    @Nested
    class Reports {

        @Test
        void salesFiguresFollowTheDocumentedDefinitions() {
            seedTwoDays();
            var r = owner().get(REPORTS + "?" + DAY_A);
            assertThat(r.status()).as(r.body()).isEqualTo(200);
            assertThat(r.<String>json("$.data.period.from")).isEqualTo("2026-10-05");
            assertThat(r.<Integer>json("$.data.period.days")).isEqualTo(1);
            assertThat(r.<String>json("$.data.period.timezone")).isEqualTo("Asia/Kolkata");

            // Placed on day A: the two completed, the unpaid one, the cancelled one and the rejected one. Not the
            // order one second before midnight, not the unpaid checkout that was never placed.
            assertThat(r.<Integer>json("$.data.sales.orders")).isEqualTo(5);
            assertThat(r.<Integer>json("$.data.sales.billedOrders")).isEqualTo(3);
            assertThat(r.<String>json("$.data.sales.grossSales")).isEqualTo("1200.00");
            assertThat(r.<String>json("$.data.sales.discounts")).isEqualTo("50.00");
            assertThat(r.<String>json("$.data.sales.netSales")).isEqualTo("1150.00");
            // Money in: 400 cash + 550 online + 300 online (later refunded). The unpaid 200 and the failed 200 are not money.
            assertThat(r.<String>json("$.data.sales.collected")).isEqualTo("1250.00");
            // Only the refund completed on day A; the 150 refund completed on day B and the failed attempt are not here.
            assertThat(r.<String>json("$.data.sales.refunds")).isEqualTo("300.00");
            assertThat(r.<String>json("$.data.sales.netCollected")).isEqualTo("950.00");
            assertThat(r.<String>json("$.data.sales.averageOrderValue")).isEqualTo("383.33");

            List<Map<String, Object>> byType = r.json("$.data.sales.byOrderType");
            assertThat(byType).extracting(b -> b.get("key") + " " + b.get("count") + " " + b.get("amount"))
                    .containsExactly("SELF_PICKUP 2 600.00", "DRIVE_IN 1 550.00");
            List<Map<String, Object>> byMethod = r.json("$.data.sales.byPaymentMethod");
            assertThat(byMethod).extracting(b -> b.get("key") + " " + b.get("count") + " " + b.get("amount"))
                    .containsExactly("RAZORPAY 2 850.00", "CASH 1 400.00");
            List<Map<String, Object>> daily = r.json("$.data.sales.daily");
            assertThat(daily).extracting(d -> d.get("date") + " " + d.get("orders") + " " + d.get("netSales") + " " + d.get("collected") + " " + d.get("refunds"))
                    .containsExactly("2026-10-05 5 1150.00 1250.00 300.00");
        }

        @Test
        void aRefundIsCountedOnceOnTheDayItCompleted() {
            seedTwoDays();
            var r = owner().get(REPORTS + "?" + BOTH_DAYS);
            assertThat(r.<Integer>json("$.data.sales.orders")).isEqualTo(6);
            assertThat(r.<Integer>json("$.data.sales.billedOrders")).isEqualTo(4);
            assertThat(r.<String>json("$.data.sales.netSales")).isEqualTo("1230.00");
            assertThat(r.<String>json("$.data.sales.collected")).isEqualTo("1330.00");
            assertThat(r.<String>json("$.data.sales.refunds")).isEqualTo("450.00"); // 300 + 150, each once
            assertThat(r.<String>json("$.data.sales.netCollected")).isEqualTo("880.00");
            List<Map<String, Object>> daily = r.json("$.data.sales.daily");
            assertThat(daily).extracting(d -> d.get("date") + " " + d.get("orders") + " " + d.get("netSales") + " " + d.get("collected") + " " + d.get("refunds"))
                    .containsExactly("2026-10-05 5 1150.00 1250.00 300.00", "2026-10-06 1 80.00 80.00 150.00");
            // The daily rows add up to the totals.
            assertThat(daily.stream().mapToDouble(d -> Double.parseDouble((String) d.get("collected"))).sum()).isEqualTo(1330.0);
        }

        @Test
        void orderAndMenuReportsUseBilledOrderItems() {
            seedTwoDays();
            ApiClient owner = owner();
            var r = owner.get(REPORTS + "?" + DAY_A);
            assertThat(r.<Integer>json("$.data.orders.orders")).isEqualTo(5);
            assertThat(r.<Integer>json("$.data.orders.completed")).isEqualTo(2);
            assertThat(r.<Integer>json("$.data.orders.cancelled")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.orders.rejected")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.orders.inProgress")).isEqualTo(1);
            List<Map<String, Object>> byStatus = r.json("$.data.orders.byStatus");
            assertThat(byStatus).extracting(s -> s.get("status") + " " + s.get("count"))
                    .containsExactly("COMPLETED 2", "CANCELLED 1", "PLACED 1", "REJECTED 1");
            assertThat(r.<String>json("$.data.orders.averageOrderValue")).isEqualTo("383.33");
            List<Map<String, Object>> pickup = r.json("$.data.orders.byPickupType");
            assertThat(pickup).extracting(b -> b.get("key") + " " + b.get("count")).containsExactly("SELF_PICKUP 4", "DRIVE_IN 1");

            // Dishes on billed orders only: 2 + 3 + 1 thalis. The cancelled and rejected orders' thalis are not sales.
            List<Map<String, Object>> dishes = r.json("$.data.orders.popularDishes");
            assertThat(dishes).extracting(d -> d.get("name") + " " + d.get("quantity") + " " + d.get("sales")).containsExactly("Fixture Thali 6 1200.00");
            assertThat(r.<Integer>json("$.data.menu.itemsSold")).isEqualTo(6);
            List<Map<String, Object>> categories = r.json("$.data.menu.byCategory");
            assertThat(categories).extracting(c -> c.get("key") + " " + c.get("count") + " " + c.get("amount")).containsExactly("Fixture Dishes 6 1200.00");
            assertThat(r.<List<String>>json("$.data.menu.noSales[*].name")).containsExactly("Fixture Lassi", "Fixture Unsold");
            assertThat(r.<Integer>json("$.data.menu.noSalesTotal")).isEqualTo(2);

            // A renamed dish stays one row under its current name; an archived dish is still reported but is not "unsold".
            jdbc.update("update menu_items set name = 'Royal Thali' where id = ?", thali);
            jdbc.update("update menu_items set archived_at = now() where id = ?", lassi);
            var later = owner.get(REPORTS + "?" + BOTH_DAYS);
            List<Map<String, Object>> renamed = later.json("$.data.menu.bestSellers");
            assertThat(renamed).extracting(d -> d.get("name") + " " + d.get("quantity")).containsExactly("Royal Thali 6", "Fixture Lassi 1");
            assertThat(later.<List<String>>json("$.data.menu.noSales[*].name")).containsExactly("Fixture Unsold");
        }

        @Test
        void bookingHallAndPaymentReports() {
            seedTwoDays();
            ApiClient owner = owner();
            var r = owner.get(REPORTS + "?" + DAY_A);
            // Table bookings by booking date. A cancelled booking is not a guest; a pending one is not confirmed.
            assertThat(r.<Integer>json("$.data.tableBookings.bookings")).isEqualTo(4);
            assertThat(r.<Integer>json("$.data.tableBookings.confirmed")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.tableBookings.completed")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.tableBookings.cancelled")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.tableBookings.pendingApproval")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.tableBookings.noShow")).isZero();
            assertThat(r.<Integer>json("$.data.tableBookings.guests")).isEqualTo(6);
            assertThat(r.<Integer>json("$.data.tableBookings.guestsServed")).isEqualTo(2);
            List<Map<String, Object>> days = r.json("$.data.tableBookings.daily");
            assertThat(days).extracting(d -> d.get("date") + " " + d.get("bookings") + " " + d.get("guests")).containsExactly("2026-10-05 2 6");

            // Party hall by the day the enquiry was received.
            assertThat(r.<Integer>json("$.data.partyHall.enquiries")).isEqualTo(3);
            assertThat(r.<Integer>json("$.data.partyHall.newEnquiries")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.partyHall.quotationsSent")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.partyHall.lost")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.partyHall.confirmed")).isZero();
            assertThat(r.<String>json("$.data.partyHall.received")).isEqualTo("10000.00");
            assertThat(r.<String>json("$.data.partyHall.outstanding")).isEqualTo("0.00"); // nothing is confirmed, so nothing is owed yet

            // Payments: every method, including the hall payment staff recorded.
            assertThat(r.<Integer>json("$.data.payments.successful")).isEqualTo(4);
            assertThat(r.<String>json("$.data.payments.successfulAmount")).isEqualTo("11250.00");
            assertThat(r.<Integer>json("$.data.payments.failed")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.payments.pending")).isEqualTo(1);
            assertThat(r.<Integer>json("$.data.payments.refunds")).isEqualTo(1);
            assertThat(r.<String>json("$.data.payments.refundAmount")).isEqualTo("300.00");
            assertThat(r.<Integer>json("$.data.payments.refundsFailed")).isEqualTo(1);
            List<Map<String, Object>> methods = r.json("$.data.payments.byMethod");
            assertThat(methods).extracting(b -> b.get("key") + " " + b.get("count") + " " + b.get("amount"))
                    .containsExactly("UPI_MANUAL 1 10000.00", "RAZORPAY 2 850.00", "CASH 1 400.00");
            assertThat(r.<Object>json("$.data.payments.reconciliation.lastRunAt")).isNull();

            jdbc.update("""
                    insert into payment_reconciliation_reports (trigger_type, period_start, period_end, captured_count, captured_amount,
                        refunded_count, refunded_amount, failed_count, checked_count, corrected_count, issue_count, provider_reachable, created_at)
                    values ('SCHEDULED', ?, ?, 3, 1250, 1, 300, 1, 3, 0, 2, true, ?)""", java.sql.Timestamp.from(A), java.sql.Timestamp.from(B),
                    java.sql.Timestamp.from(A.plusSeconds(50_000)));
            var again = owner.get(REPORTS + "?" + DAY_A);
            assertThat(again.<Integer>json("$.data.payments.reconciliation.lastRunIssues")).isEqualTo(2);
            assertThat(again.<Integer>json("$.data.payments.reconciliation.runsWithIssues")).isEqualTo(1);
            assertThat(again.<Boolean>json("$.data.payments.reconciliation.providerReachable")).isTrue();
        }

        @Test
        void anEmptyPeriodIsAllZerosNotAnError() {
            var r = owner().get(REPORTS + "?range=LAST_7_DAYS");
            assertThat(r.status()).isEqualTo(200);
            assertThat(r.<Integer>json("$.data.period.days")).isEqualTo(7);
            assertThat(r.<String>json("$.data.period.to")).isEqualTo(LocalDate.now(IST).toString());
            assertThat(r.<Integer>json("$.data.sales.orders")).isZero();
            assertThat(r.<String>json("$.data.sales.netCollected")).isEqualTo("0.00");
            assertThat(r.<Object>json("$.data.sales.averageOrderValue")).isNull(); // no orders: no average, not 0
            assertThat(r.<List<?>>json("$.data.sales.daily")).hasSize(7);
            assertThat(r.<List<?>>json("$.data.orders.popularDishes")).isEmpty();
            assertThat(r.<Integer>json("$.data.menu.noSalesTotal")).isEqualTo(3);
        }

        @Test
        void rangesAreValidated() {
            ApiClient owner = owner();
            String tomorrow = LocalDate.now(IST).plusDays(1).toString();
            assertThat(owner.get(REPORTS + "?range=YESTERDAY").<Integer>json("$.data.period.days")).isEqualTo(1);
            assertThat(owner.get(REPORTS + "?range=last_30_days").<Integer>json("$.data.period.days")).isEqualTo(30);
            assertThat(owner.get(REPORTS + "?range=THIS_CENTURY").errorCode()).isEqualTo("INVALID_RANGE");
            assertThat(owner.get(REPORTS + "?range=CUSTOM").<String>json("$.error.fields[0].field")).isEqualTo("from");
            assertThat(owner.get(REPORTS + "?range=CUSTOM&from=2026-10-05").<String>json("$.error.fields[0].field")).isEqualTo("to");
            assertThat(owner.get(REPORTS + "?range=CUSTOM&from=2026-10-06&to=2026-10-05").<String>json("$.error.fields[0].field")).isEqualTo("to");
            assertThat(owner.get(REPORTS + "?range=CUSTOM&from=2026-10-05&to=" + tomorrow).<String>json("$.error.fields[0].field")).isEqualTo("to");
            assertThat(owner.get(REPORTS + "?range=CUSTOM&from=2025-01-01&to=2026-10-05").<String>json("$.error.fields[0].field")).isEqualTo("from");
            assertThat(owner.get(REPORTS + "?range=CUSTOM&from=05-10-2026&to=2026-10-05").errorCode()).isEqualTo("INVALID_PARAMETER");
        }

        @Test
        void csvExportsMatchTheScreenAreFormulaSafeAndAudited() {
            seedTwoDays();
            jdbc.update("update menu_items set name = '=SUM(A1:A9)' where id = ?", thali);
            ApiClient owner = owner();

            var sales = owner.get(REPORTS + "/export.csv?report=SALES&" + BOTH_DAYS);
            assertThat(sales.status()).isEqualTo(200);
            assertThat(sales.header("Content-Type")).startsWith("text/csv");
            assertThat(sales.header("Content-Disposition")).isEqualTo("attachment; filename=\"caffino-grand-sales-report.csv\"");
            String[] rows = sales.body().replace("﻿", "").split("\r\n");
            assertThat(rows).containsExactly(
                    "\"Date\",\"Orders placed\",\"Net sales (INR)\",\"Collected (INR)\",\"Refunds (INR)\",\"Net collected (INR)\"",
                    "\"2026-10-05\",5,\"1150.00\",\"1250.00\",\"300.00\",\"950.00\"",
                    "\"2026-10-06\",1,\"80.00\",\"80.00\",\"150.00\",\"-70.00\"");

            String[] menu = owner.get(REPORTS + "/export.csv?report=menu&" + DAY_A).body().replace("﻿", "").split("\r\n");
            assertThat(menu[1]).isEqualTo("\"'=SUM(A1:A9)\",\"Fixture Dishes\",6,\"1200.00\""); // a formula-looking name is exported as text

            String[] orders = owner.get(REPORTS + "/export.csv?report=ORDERS&" + DAY_A).body().replace("﻿", "").split("\r\n");
            assertThat(orders).hasSize(6);
            assertThat(orders[1]).isEqualTo("\"#" + orderNumberAt(A) + "\",\"2026-10-05 00:00\",\"Completed\",\"Self pickup\",2,\"400.00\",\"0.00\",\"0.00\",\"0.00\",\"400.00\",\"Pay at pickup\",\"Paid\"");
            // Business figures only: no customer name or phone in any export.
            for (String report : List.of("ORDERS", "TABLE_BOOKINGS", "PARTY_HALL", "PAYMENTS")) {
                String body = owner.get(REPORTS + "/export.csv?report=" + report + "&" + BOTH_DAYS).body();
                assertThat(body).as(report).doesNotContain("Asha").doesNotContain("9876543210").doesNotContain("Fixture Guest")
                        .doesNotContain("order_FIXTURE");
            }
            String[] payments = owner.get(REPORTS + "/export.csv?report=PAYMENTS&" + DAY_A).body().replace("﻿", "").split("\r\n");
            assertThat(payments).hasSize(5);
            assertThat(payments[2]).contains("\"Party hall advance\"").contains("\"Upi manual\"").contains("\"10000.00\"");

            assertThat(owner.get(REPORTS + "/export.csv?report=EVERYTHING&" + DAY_A).errorCode()).isEqualTo("INVALID_REPORT");
            var audit = auditRows("reports.exported");
            assertThat(audit).hasSize(8);
            assertThat(audit.getFirst().get("after_state").toString()).contains("\"report\": \"SALES\"").contains("\"rows\": 2");
        }

        private long orderNumberAt(Instant placedAt) {
            return jdbc.queryForObject("select order_number from orders where placed_at = ?", Long.class, java.sql.Timestamp.from(placedAt));
        }

        @Test
        void reportsNeedPermissionAndThePaymentReportNeedsPaymentsViewToo() {
            seedTwoDays();
            assertThat(manager().get(REPORTS + "?" + DAY_A).<Integer>json("$.data.payments.successful")).isEqualTo(4);

            ApiClient kitchen = kitchen();
            assertThat(kitchen.get(REPORTS + "?" + DAY_A).status()).isEqualTo(403);
            assertThat(kitchen.get(REPORTS + "/export.csv?report=SALES&" + DAY_A).status()).isEqualTo(403);
            assertThat(kitchen.get(DASHBOARD).status()).isEqualTo(403);
            assertThat(loggedInCustomer("9111122222").get(REPORTS).status()).isEqualTo(403);
            assertThat(client().get(REPORTS).status()).isEqualTo(401);

            // reports.view without payments.view: the operational reports, but no payment report or payment export.
            grantKitchen("reports.view");
            try {
                ApiClient limited = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
                var r = limited.get(REPORTS + "?" + DAY_A);
                assertThat(r.status()).isEqualTo(200);
                assertThat(r.<Integer>json("$.data.orders.orders")).isEqualTo(5);
                assertThat(r.<Object>json("$.data.payments")).isNull();
                assertThat(limited.get(REPORTS + "/export.csv?report=ORDERS&" + DAY_A).status()).isEqualTo(200);
                assertThat(limited.get(REPORTS + "/export.csv?report=PAYMENTS&" + DAY_A).status()).isEqualTo(403);
            } finally {
                revokeKitchen("reports.view");
            }
        }
    }

    // ================================================================== dashboard

    @Nested
    class DashboardToday {

        final Instant startOfToday = ZonedDateTime.now(IST).toLocalDate().atStartOfDay(IST).toInstant();

        private void seedToday() {
            // Today (from the first instant of the business day).
            UUID t1 = fx.order(customer, startOfToday, "COMPLETED", "SELF_PICKUP", "PAY_AT_PICKUP", thali, "Fixture Thali", "200.00", 1, "0");
            fx.orderPayment(t1, "CASH", "CAPTURED", "200.00", "0", startOfToday, cashier);
            fx.order(customer, startOfToday, "PLACED", "DRIVE_IN", "PAY_AT_PICKUP", thali, "Fixture Thali", "300.00", 1, "0");            // active, unpaid
            fx.order(customer, startOfToday, "CANCELLED", "SELF_PICKUP", "PAY_AT_PICKUP", thali, "Fixture Thali", "200.00", 1, "0");
            fx.order(customer, startOfToday, "PENDING_PAYMENT", "SELF_PICKUP", "ONLINE", thali, "Fixture Thali", "200.00", 1, "0");

            // Yesterday (the last second of it).
            UUID y1 = fx.order(customer, startOfToday.minusSeconds(1), "COMPLETED", "SELF_PICKUP", "PAY_AT_PICKUP", lassi, "Fixture Lassi", "100.00", 1, "0");
            fx.orderPayment(y1, "CASH", "CAPTURED", "100.00", "0", startOfToday.minusSeconds(1), cashier);
            // Ordered yesterday, paid online today, partly refunded today: today's money, not today's order.
            UUID y2 = fx.order(customer, startOfToday.minusSeconds(1), "COMPLETED", "SELF_PICKUP", "ONLINE", thali, "Fixture Thali", "500.00", 1, "0");
            UUID p = fx.orderPayment(y2, "RAZORPAY", "PARTIALLY_REFUNDED", "500.00", "150.00", startOfToday, null);
            fx.refund(p, "150.00", "PROCESSED", startOfToday);
            fx.refund(p, "50.00", "PENDING", startOfToday);                                                                              // not completed: not counted

            fx.tableBooking(customer, "+919876543210", startOfToday.plusSeconds(43_200), 4, "CONFIRMED", startOfToday.minusSeconds(3600));
            fx.tableBooking(customer, "+919876543211", startOfToday.plusSeconds(46_800), 2, "PENDING_APPROVAL", startOfToday.minusSeconds(3600));
            fx.tableBooking(customer, "+919876543212", startOfToday.plusSeconds(50_400), 6, "CANCELLED", startOfToday.minusSeconds(3600));
            fx.tableBooking(customer, "+919876543213", startOfToday.minusSeconds(3600), 8, "CONFIRMED", startOfToday.minusSeconds(86_400)); // yesterday

            fx.hallEnquiry(customer, "+919876543210", LocalDate.now(IST).plusDays(40), 80, "REQUESTED", null, startOfToday.minusSeconds(86_400 * 3L));
            UUID quoted = fx.hallEnquiry(customer, "+919876543210", LocalDate.now(IST).plusDays(41), 60, "QUOTED", "40000.00", startOfToday);
            fx.hallPaymentReceived(quoted, "ADVANCE", "CASH", "1000.00", startOfToday, cashier);
            fx.hallEnquiry(customer, "+919876543210", LocalDate.now(IST).plusDays(42), 40, "CANCELLED", null, startOfToday);
        }

        @Test
        void todaysFiguresUseTheRestaurantDayAndTheDocumentedDefinitions() {
            seedToday();
            var d = owner().get(DASHBOARD);
            assertThat(d.status()).as(d.body()).isEqualTo(200);
            assertThat(d.<String>json("$.data.businessDate")).isEqualTo(LocalDate.now(IST).toString());
            assertThat(d.<String>json("$.data.timezone")).isEqualTo("Asia/Kolkata");

            // Placed today and not cancelled: the completed one and the active one. Yesterday's last-second orders are not today's.
            assertThat(d.<Integer>json("$.data.ordersToday")).isEqualTo(2);
            assertThat(d.<Integer>json("$.data.activeOrders")).isEqualTo(1);
            // Money in today: 200 cash + 500 online (for yesterday's order) + 1000 hall = 1700; less the 150 refund completed today.
            assertThat(d.<String>json("$.data.collectedToday")).isEqualTo("1700.00");
            assertThat(d.<String>json("$.data.refundedToday")).isEqualTo("150.00");
            assertThat(d.<String>json("$.data.revenueToday")).isEqualTo("1550.00");
            // Bookings for today: confirmed + awaiting approval. Cancelled and yesterday's are not counted.
            assertThat(d.<Integer>json("$.data.tableBookingsToday")).isEqualTo(2);
            assertThat(d.<Integer>json("$.data.guestsToday")).isEqualTo(4);
            assertThat(d.<Integer>json("$.data.bookingsAwaitingApproval")).isEqualTo(1);
            // Open enquiries: new + quoted, whatever day they arrived. The cancelled one is not open.
            assertThat(d.<Integer>json("$.data.openHallEnquiries")).isEqualTo(2);

            List<Map<String, Object>> live = d.json("$.data.liveOrders");
            assertThat(live).hasSize(1);
            assertThat(live.getFirst().get("status")).isEqualTo("PLACED");
            assertThat(live.getFirst().get("total")).isEqualTo("300.00");
            assertThat(live.getFirst().get("itemCount")).isEqualTo(1);
            assertThat(live.getFirst()).doesNotContainKeys("customerName", "customerPhone");
            assertThat(d.<List<String>>json("$.data.todaysBookings[*].status")).containsExactly("CONFIRMED", "PENDING_APPROVAL");
            assertThat(d.<List<String>>json("$.data.hallEnquiries[*].status")).containsExactly("QUOTED", "REQUESTED");
        }

        @Test
        void anEmptyDayIsZeroAndAFigureWithoutPermissionIsAbsentNotZero() {
            var empty = owner().get(DASHBOARD);
            assertThat(empty.<Integer>json("$.data.ordersToday")).isZero();
            assertThat(empty.<String>json("$.data.revenueToday")).isEqualTo("0.00");
            assertThat(empty.<List<?>>json("$.data.liveOrders")).isEmpty();

            seedToday();
            // A role with the overview and the orders board only: orders are shown; money, bookings and enquiries are not.
            createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
            grantKitchen("dashboard.view");
            try {
                var d = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD).get(DASHBOARD);
                assertThat(d.status()).isEqualTo(200);
                assertThat(d.<Integer>json("$.data.ordersToday")).isEqualTo(2);
                assertThat(d.<List<?>>json("$.data.liveOrders")).hasSize(1);
                for (String hidden : List.of("revenueToday", "collectedToday", "refundedToday", "tableBookingsToday", "guestsToday",
                        "bookingsAwaitingApproval", "openHallEnquiries", "todaysBookings", "hallEnquiries")) {
                    assertThat(d.<Object>json("$.data." + hidden)).as(hidden).isNull();
                }
            } finally {
                revokeKitchen("dashboard.view");
            }
            assertThat(manager().get(DASHBOARD).<String>json("$.data.revenueToday")).isEqualTo("1550.00");
        }
    }
}
