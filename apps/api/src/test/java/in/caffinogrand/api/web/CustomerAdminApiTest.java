package in.caffinogrand.api.web;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.BusinessFixtures;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 10 customer directory through the real HTTP stack: search by name and mobile number, paging,
 * sorting and filters in the database, the customer detail and histories, what staff may and may not
 * see, the Owner-only CSV export (formula-safe, audited) and role enforcement.
 */
class CustomerAdminApiTest extends WebIntegrationTest {

    static final String CUSTOMERS = "/api/v1/admin/customers";
    static final Instant T = Instant.parse("2026-10-05T06:30:00Z");

    BusinessFixtures fx;
    UUID asha, bala, chitra, formula, staffUser, dish;

    @BeforeEach
    void seed() {
        fx = new BusinessFixtures(jdbc);
        staffUser = fx.staffUser("fixture-cashier@caffino.test");
        dish = fx.dish(fx.category("Fixture Dishes"), "Fixture Thali", "200.00");
        asha = fx.customer("+919876543210", "Asha Rao", T);
        bala = fx.customer("+919123456789", "Bala Krishna", T.plusSeconds(86_400));
        chitra = fx.customer("+919000011111", null, T.plusSeconds(2 * 86_400));
        formula = fx.customer("+919555500000", "=HYPERLINK(\"http://evil.test\",\"Click\")", T.plusSeconds(3 * 86_400));

        // Asha: two paid orders (one partly refunded), an unpaid one, a failed online attempt, a booking and an enquiry.
        UUID o1 = fx.order(asha, T.plusSeconds(3600), "COMPLETED", "SELF_PICKUP", "PAY_AT_PICKUP", dish, "Fixture Thali", "200.00", 2, "0");
        fx.orderPayment(o1, "CASH", "CAPTURED", "400.00", "0", T.plusSeconds(4000), staffUser);
        UUID o2 = fx.order(asha, T.plusSeconds(7200), "COMPLETED", "DRIVE_IN", "ONLINE", dish, "Fixture Thali", "200.00", 3, "50.00");
        UUID p2 = fx.orderPayment(o2, "RAZORPAY", "PARTIALLY_REFUNDED", "550.00", "150.00", T.plusSeconds(7300), null);
        fx.refund(p2, "150.00", "PROCESSED", T.plusSeconds(9000));
        fx.order(asha, T.plusSeconds(10_000), "PLACED", "SELF_PICKUP", "PAY_AT_PICKUP", dish, "Fixture Thali", "200.00", 1, "0");
        UUID o4 = fx.order(asha, T.plusSeconds(11_000), "CANCELLED", "SELF_PICKUP", "ONLINE", dish, "Fixture Thali", "200.00", 1, "0");
        fx.orderPayment(o4, "RAZORPAY", "FAILED", "200.00", "0", T.plusSeconds(11_100), null);
        fx.order(asha, T.plusSeconds(12_000), "PENDING_PAYMENT", "SELF_PICKUP", "ONLINE", dish, "Fixture Thali", "200.00", 1, "0");
        fx.tableBooking(asha, "+919876543210", T.plusSeconds(5 * 86_400), 4, "CONFIRMED", T.plusSeconds(20_000));
        UUID enquiry = fx.hallEnquiry(asha, "+919876543210", LocalDate.of(2026, 12, 20), 80, "QUOTED", "40000.00", T.plusSeconds(30_000));
        fx.hallPaymentReceived(enquiry, "ADVANCE", "UPI_MANUAL", "10000.00", T.plusSeconds(31_000), staffUser);

        // Bala: one booking only. Chitra and the formula-named customer: no activity.
        fx.tableBooking(bala, "+919123456789", T.plusSeconds(6 * 86_400), 2, "CANCELLED", T.plusSeconds(40_000));
    }

    @AfterEach
    void clean() {
        jdbc.execute("TRUNCATE booking_payments, refunds, payment_transactions, payments, orders, table_bookings, party_hall_bookings, menu_items, food_categories CASCADE");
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

    private static ApiClient.Response search(ApiClient staff, String q) {
        return staff.perform(MockMvcRequestBuilders.get(CUSTOMERS).param("q", q).accept(MediaType.APPLICATION_JSON), false);
    }

    @Test
    void directoryShowsCountedFiguresNewestFirst() {
        var list = owner().get(CUSTOMERS);
        assertThat(list.status()).isEqualTo(200);
        assertThat(list.<Integer>json("$.data.total")).isEqualTo(4);
        assertThat(list.<List<String>>json("$.data.customers[*].phone"))
                .containsExactly("+919555500000", "+919000011111", "+919123456789", "+919876543210");

        Map<String, Object> row = list.<List<Map<String, Object>>>json("$.data.customers").get(3);
        assertThat(row.get("name")).isEqualTo("Asha Rao");
        assertThat(row.get("orders")).isEqualTo(4);             // the abandoned PENDING_PAYMENT checkout is not an order
        assertThat(row.get("tableBookings")).isEqualTo(1);
        assertThat(row.get("hallEnquiries")).isEqualTo(1);
        // Received 400 (cash) + 550 (online) − 150 refunded; the unpaid, failed and pending ones count as nothing.
        assertThat(row.get("totalSpent")).isEqualTo("800.00");
        assertThat(row.get("lastActivityAt")).isEqualTo(T.plusSeconds(30_000).toString());
        assertThat(row.get("registeredAt")).isEqualTo(T.toString());

        Map<String, Object> quiet = list.<List<Map<String, Object>>>json("$.data.customers").get(1);
        assertThat(quiet.get("name")).isNull();
        assertThat(quiet.get("orders")).isEqualTo(0);
        assertThat(quiet.get("totalSpent")).isEqualTo("0.00");
        assertThat(quiet.get("lastActivityAt")).isNull();
        // Nothing sensitive is part of a row.
        assertThat(row.keySet()).containsExactlyInAnyOrder("id", "name", "phone", "registeredAt", "orders", "tableBookings",
                "hallEnquiries", "lastActivityAt", "totalSpent");
    }

    @Test
    void searchByNameOrMobileNumberAndTreatWildcardsLiterally() {
        ApiClient owner = owner();
        assertThat(search(owner, "asha").<List<String>>json("$.data.customers[*].name")).containsExactly("Asha Rao");
        assertThat(search(owner, "KRISH").<List<String>>json("$.data.customers[*].name")).containsExactly("Bala Krishna");
        assertThat(search(owner, "98765 43210").<List<String>>json("$.data.customers[*].name")).containsExactly("Asha Rao");
        assertThat(search(owner, "+91 91234").<List<String>>json("$.data.customers[*].name")).containsExactly("Bala Krishna");
        assertThat(search(owner, "00001").<List<String>>json("$.data.customers[*].phone")).containsExactly("+919000011111");
        assertThat(search(owner, "12").<Integer>json("$.data.total")).isZero();        // too few digits to be a phone search
        assertThat(search(owner, "%").<Integer>json("$.data.total")).isZero();
        assertThat(search(owner, "_").<Integer>json("$.data.total")).isZero();
        assertThat(search(owner, "nobody").<List<?>>json("$.data.customers")).isEmpty();
        assertThat(search(owner, "x".repeat(101)).errorCode()).isEqualTo("QUERY_TOO_LONG");
        // A search for another customer's exact number returns only that customer.
        assertThat(search(owner, "9123456789").<Integer>json("$.data.total")).isEqualTo(1);
    }

    @Test
    void filtersSortingAndPagingRunInTheDatabase() {
        ApiClient owner = owner();
        assertThat(owner.get(CUSTOMERS + "?filter=ORDERED").<List<String>>json("$.data.customers[*].name")).containsExactly("Asha Rao");
        assertThat(owner.get(CUSTOMERS + "?filter=BOOKED").<List<String>>json("$.data.customers[*].name"))
                .containsExactly("Bala Krishna", "Asha Rao");
        assertThat(owner.get(CUSTOMERS + "?filter=NO_ACTIVITY").<Integer>json("$.data.total")).isEqualTo(2);

        assertThat(owner.get(CUSTOMERS + "?sort=NAME").<List<String>>json("$.data.customers[*].phone"))
                .containsExactly("+919555500000", "+919876543210", "+919123456789", "+919000011111"); // unnamed customers last
        assertThat(owner.get(CUSTOMERS + "?sort=SPENT").<String>json("$.data.customers[0].name")).isEqualTo("Asha Rao");
        assertThat(owner.get(CUSTOMERS + "?sort=ORDERS").<String>json("$.data.customers[0].name")).isEqualTo("Asha Rao");
        assertThat(owner.get(CUSTOMERS + "?sort=LAST_ACTIVITY").<List<String>>json("$.data.customers[*].name").subList(0, 2))
                .containsExactly("Bala Krishna", "Asha Rao");

        var page2 = owner.get(CUSTOMERS + "?size=3&page=1");
        assertThat(page2.<Integer>json("$.data.totalPages")).isEqualTo(2);
        assertThat(page2.<List<String>>json("$.data.customers[*].name")).containsExactly("Asha Rao");
        assertThat(owner.get(CUSTOMERS + "?size=5000").<Integer>json("$.data.size")).isEqualTo(100); // capped
        assertThat(owner.get(CUSTOMERS + "?sort=RANDOM").errorCode()).isEqualTo("INVALID_SORT");
        assertThat(owner.get(CUSTOMERS + "?filter=VIP").errorCode()).isEqualTo("INVALID_FILTER");
    }

    @Test
    void detailShowsProfileAddressesAndHistories() {
        ApiClient owner = owner();
        jdbc.update("""
                insert into customer_addresses (customer_id, label, line1, city, state, postal_code, is_default)
                values (?, 'Home', '12 Test Street', 'Karimnagar', 'Telangana', '505001', true)""", asha);

        var detail = owner.get(CUSTOMERS + "/" + asha);
        assertThat(detail.status()).isEqualTo(200);
        assertThat(detail.<String>json("$.data.name")).isEqualTo("Asha Rao");
        assertThat(detail.<String>json("$.data.phone")).isEqualTo("+919876543210");
        assertThat(detail.<String>json("$.data.status")).isEqualTo("ACTIVE");
        assertThat(detail.<String>json("$.data.phoneVerifiedAt")).isEqualTo(T.toString());
        assertThat(detail.<String>json("$.data.totalSpent")).isEqualTo("800.00");
        assertThat(detail.<String>json("$.data.addresses[0].line1")).isEqualTo("12 Test Street");
        assertThat(detail.<String>json("$.data.addresses[0].postalCode")).isEqualTo("505001");

        var orders = owner.get(CUSTOMERS + "/" + asha + "/orders");
        assertThat(orders.<Integer>json("$.data.total")).isEqualTo(4);
        assertThat(orders.<List<String>>json("$.data.rows[*].status")).containsExactly("CANCELLED", "PLACED", "COMPLETED", "COMPLETED");
        assertThat(orders.<List<String>>json("$.data.rows[*].total")).containsExactly("200.00", "200.00", "550.00", "400.00");
        assertThat(orders.<List<String>>json("$.data.rows[*].paymentStatus")).containsExactly("FAILED", "UNPAID", "PARTIALLY_REFUNDED", "PAID");
        assertThat(orders.<String>json("$.data.rows[2].fulfilmentType")).isEqualTo("DRIVE_IN");

        var bookings = owner.get(CUSTOMERS + "/" + asha + "/table-bookings");
        assertThat(bookings.<Integer>json("$.data.rows[0].partySize")).isEqualTo(4);
        assertThat(bookings.<String>json("$.data.rows[0].status")).isEqualTo("CONFIRMED");

        var enquiries = owner.get(CUSTOMERS + "/" + asha + "/hall-enquiries");
        assertThat(enquiries.<String>json("$.data.rows[0].status")).isEqualTo("QUOTED");
        assertThat(enquiries.<String>json("$.data.rows[0].quotedAmount")).isEqualTo("40000.00");
        assertThat(enquiries.<String>json("$.data.rows[0].advancePaid")).isEqualTo("10000.00");
        assertThat(enquiries.<String>json("$.data.rows[0].eventDate")).isEqualTo("2026-12-20");

        var payments = owner.get(CUSTOMERS + "/" + asha + "/payments");
        assertThat(payments.<Integer>json("$.data.total")).isEqualTo(4);
        assertThat(payments.<List<String>>json("$.data.rows[*].kind")).containsExactly("PARTY_HALL", "ORDER", "ORDER", "ORDER");
        assertThat(payments.<List<String>>json("$.data.rows[*].status")).containsExactly("RECEIVED", "FAILED", "PARTIALLY_REFUNDED", "CAPTURED");
        assertThat(payments.<String>json("$.data.rows[2].refunded")).isEqualTo("150.00");
        // No provider identifiers, signatures or payloads leave the server.
        assertThat(payments.body()).doesNotContain("order_FIXTURE").doesNotContain("razorpay").doesNotContain("idempotency");

        // Another customer's history is their own.
        assertThat(owner.get(CUSTOMERS + "/" + bala + "/orders").<List<?>>json("$.data.rows")).isEmpty();
        assertThat(owner.get(CUSTOMERS + "/" + bala + "/table-bookings").<String>json("$.data.rows[0].status")).isEqualTo("CANCELLED");

        assertThat(owner.get(CUSTOMERS + "/" + UUID.randomUUID()).status()).isEqualTo(404);
        assertThat(owner.get(CUSTOMERS + "/" + UUID.randomUUID() + "/orders").status()).isEqualTo(404);
        assertThat(owner.get(CUSTOMERS + "/not-a-uuid").errorCode()).isEqualTo("INVALID_PARAMETER");
    }

    @Test
    void deletedAccountsAndStaffAreNeverListed() {
        jdbc.update("update users set deleted_at = now() where phone_e164 = '+919123456789'");
        ApiClient owner = owner();
        assertThat(owner.get(CUSTOMERS).<Integer>json("$.data.total")).isEqualTo(3);
        assertThat(owner.get(CUSTOMERS + "/" + bala).status()).isEqualTo(404);
        assertThat(search(owner, "owner").<Integer>json("$.data.total")).isZero(); // staff accounts are not customers
    }

    @Test
    void theDirectoryIsReadOnly() {
        ApiClient owner = owner();
        assertThat(owner.post(CUSTOMERS, "{}").status()).isEqualTo(405);
        assertThat(owner.put(CUSTOMERS + "/" + asha, "{\"name\":\"X\"}").status()).isEqualTo(405);
        assertThat(owner.delete(CUSTOMERS + "/" + asha).status()).isEqualTo(405);
        assertThat(jdbc.queryForObject("select full_name from customers where id = ?", String.class, asha)).isEqualTo("Asha Rao");
    }

    @Test
    void exportIsOwnerOnlyFormulaSafeAndAudited() {
        ApiClient owner = owner();
        var csv = owner.get(CUSTOMERS + "/export.csv");
        assertThat(csv.status()).isEqualTo(200);
        assertThat(csv.header("Content-Type")).startsWith("text/csv");
        assertThat(csv.header("Content-Disposition")).startsWith("attachment; filename=\"caffino-grand-customers-").endsWith(".csv\"");
        String[] lines = csv.body().replace("﻿", "").split("\r\n");
        assertThat(lines).hasSize(5);
        assertThat(lines[0]).isEqualTo("\"Name\",\"Mobile\",\"Registered\",\"Orders\",\"Table bookings\",\"Party hall enquiries\",\"Last activity\",\"Total spent (INR)\"");
        // A name that is a spreadsheet formula is exported as text; so is the "+91…" number.
        assertThat(lines[1]).startsWith("\"'=HYPERLINK(\"\"http://evil.test\"\",\"\"Click\"\")\",\"'+919555500000\",");
        assertThat(lines[4]).isEqualTo("\"Asha Rao\",\"'+919876543210\",\"2026-10-05 12:00\",4,1,1,\"2026-10-05 20:20\",\"800.00\"");
        assertThat(lines[2]).startsWith("\"\",\"'+919000011111\",");

        var audit = auditRows("customers.exported");
        assertThat(audit).hasSize(1);
        assertThat(audit.getFirst().get("after_state").toString()).contains("\"rows\": 4").doesNotContain("Asha");

        assertThat(manager().get(CUSTOMERS + "/export.csv").status()).isEqualTo(403);
        assertThat(kitchen().get(CUSTOMERS + "/export.csv").status()).isEqualTo(403);
        assertThat(auditRows("customers.exported")).hasSize(1);
    }

    @Test
    void rolesAreEnforcedOnTheServer() {
        ApiClient manager = manager();
        assertThat(manager.get(CUSTOMERS).status()).isEqualTo(200);
        assertThat(manager.get(CUSTOMERS + "/" + asha).status()).isEqualTo(200);
        assertThat(manager.get(CUSTOMERS + "/" + asha + "/payments").status()).isEqualTo(200); // managers hold payments.view

        ApiClient kitchen = kitchen();
        for (String url : List.of("", "/" + asha, "/" + asha + "/orders", "/" + asha + "/table-bookings", "/" + asha + "/hall-enquiries",
                "/" + asha + "/payments")) {
            assertThat(kitchen.get(CUSTOMERS + url).status()).as(url).isEqualTo(403);
        }
        assertThat(loggedInCustomer("9111122222").get(CUSTOMERS).status()).isEqualTo(403);
        assertThat(client().get(CUSTOMERS).status()).isEqualTo(401);

        // customers.view alone does not open the payment history.
        jdbc.update("""
                insert into role_permissions (role_id, permission_id)
                select r.id, p.id from roles r, permissions p where r.code = 'KITCHEN_STAFF' and p.code = 'customers.view'""");
        try {
            ApiClient limited = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
            assertThat(limited.get(CUSTOMERS + "/" + asha + "/orders").status()).isEqualTo(200);
            assertThat(limited.get(CUSTOMERS + "/" + asha + "/payments").status()).isEqualTo(403);
        } finally {
            jdbc.update("""
                    delete from role_permissions where role_id = (select id from roles where code = 'KITCHEN_STAFF')
                       and permission_id = (select id from permissions where code = 'customers.view')""");
        }
    }
}
