package in.caffinogrand.api.web;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditRecorded;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.notifications.customer.CustomerNotificationService;
import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.BusinessFixtures;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Customer notifications end to end: real events (placing an order, staff accepting and preparing it, a
 * booking being confirmed or declined, a hall quotation) create one stored notification for the right
 * customer; a customer reads, marks and deletes only their own; the restaurant's switches and the customer's
 * preferences decide what is created; promotional messages reach only customers who opted in.
 */
class CustomerNotificationApiTest extends WebIntegrationTest {

    static final String MINE = "/api/v1/customers/me/notifications";
    static final String ADMIN = "/api/v1/admin/customer-notifications";
    static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    @Autowired
    CustomerNotificationService service;

    BusinessFixtures fx;
    UUID dish;
    ApiClient owner, manager, asha, bala;

    @BeforeEach
    void people() {
        fx = new BusinessFixtures(jdbc);
        dish = fx.dish(fx.category("Fixture Dishes"), "Fixture Lassi", "80.00");
        jdbc.update("update restaurant_settings set accepting_orders = true");
        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        owner = loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
        manager = loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
        asha = loggedInCustomer("9876543210");
        bala = loggedInCustomer("9876543211");
    }

    @AfterEach
    void clean() {
        jdbc.execute("""
                TRUNCATE booking_payments, refunds, payment_transactions, payments, coupon_redemptions, orders, table_bookings,
                         party_hall_bookings, restaurant_tables, business_hours, menu_items, food_categories,
                         customer_inapp_preferences, customer_announcements CASCADE""");
        jdbc.update("delete from notifications");
        jdbc.update("update customer_notification_topics set enabled = true");
        jdbc.update("""
                update restaurant_settings set accepting_orders = false, table_booking_duration_minutes = null, table_turnover_buffer_minutes = null,
                       booking_advance_days = null, max_guests_per_booking = null, approval_required_above_guests = null""");
    }

    // ------------------------------------------------------------------ helpers

    private long placeOrder(ApiClient customer) {
        var res = customer.post("/api/v1/customers/me/orders",
                "{\"lines\":[{\"menuItemId\":\"" + dish + "\",\"addOnIds\":[],\"quantity\":2}],\"customerName\":\"Asha Rao\","
                        + "\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":160.00}",
                Map.of("Idempotency-Key", UUID.randomUUID().toString()));
        assertThat(res.status()).as(res.body()).isEqualTo(201);
        return ((Number) res.json("$.data.orderNumber")).longValue();
    }

    private void staff(ApiClient staff, long order, String action) {
        var res = staff.post("/api/v1/admin/orders/" + order + "/" + action, null);
        assertThat(res.status()).as(action + ": " + res.body()).isEqualTo(200);
    }

    private static List<String> titles(ApiClient customer) {
        return customer.get(MINE).json("$.data.notifications[*].title");
    }

    private static List<String> types(ApiClient customer) {
        return customer.get(MINE).json("$.data.notifications[*].type");
    }

    private static int unread(ApiClient customer) {
        return customer.get(MINE + "/unread-count").json("$.data.unread");
    }

    private static String firstId(ApiClient customer) {
        return customer.get(MINE).json("$.data.notifications[0].id");
    }

    private UUID customerId(String tenDigitPhone) {
        return jdbc.queryForObject("select c.id from customers c join users u on u.id = c.user_id where u.phone_e164 = ?", UUID.class, "+91" + tenDigitPhone);
    }

    private UUID orderId(long number) {
        return jdbc.queryForObject("select id from orders where order_number = ?", UUID.class, number);
    }

    private long customerRows() {
        return jdbc.queryForObject("select count(*) from notifications where channel = 'IN_APP' and category <> 'STAFF_ALERT'", Long.class);
    }

    private int fire(String action, String entityType, UUID entityId) {
        return service.notifyCustomer(new AuditRecorded(UUID.randomUUID(), AuditEvent.of(action, ActorType.STAFF, null, entityType, entityId, Map.of())));
    }

    private void optIn(ApiClient customer, String key, boolean enabled) {
        var res = customer.put(MINE + "/preferences", "{\"preferences\":[{\"key\":\"" + key + "\",\"enabled\":" + enabled + "}]}");
        assertThat(res.status()).as(res.body()).isEqualTo(200);
    }

    /** Opens table booking: 60-minute slots, 10:00–22:00 every day, two combinable tables of four; over 6 guests needs approval. */
    private void openTableBooking() {
        jdbc.update("""
                update restaurant_settings set table_booking_enabled = true, table_booking_duration_minutes = 60, table_turnover_buffer_minutes = 0,
                       booking_advance_days = 7, max_guests_per_booking = 12, approval_required_above_guests = 6""");
        for (int d = 1; d <= 7; d++) {
            jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('TABLE_BOOKING', ?, '10:00', '22:00')", d);
        }
        for (String code : List.of("T1", "T2")) {
            jdbc.update("insert into restaurant_tables (code, seating_area, min_capacity, max_capacity, combinable, sort_order) values (?, 'Indoor', 2, 4, true, 1)", code);
        }
    }

    private long book(ApiClient customer, int hour, int guests) {
        Instant start = LocalDate.now(IST).plusDays(1).atTime(LocalTime.of(hour, 0)).atZone(IST).toInstant();
        var res = customer.post("/api/v1/customers/me/table-bookings", "{\"startsAt\":\"" + start + "\",\"partySize\":" + guests + ",\"guestName\":\"Asha Rao\"}");
        assertThat(res.status()).as(res.body()).isEqualTo(201);
        return ((Number) res.json("$.data.bookingNumber")).longValue();
    }

    // ================================================================== orders (real events)

    @Test
    void anOrderNotifiesItsCustomerAtEveryStepOnceAndNobodyElse() {
        long n = placeOrder(asha);
        assertThat(titles(asha)).containsExactly("Order #" + n + " placed");
        assertThat(unread(asha)).isEqualTo(1);
        var first = asha.get(MINE);
        assertThat(first.<String>json("$.data.notifications[0].topic")).isEqualTo("ORDERS");
        assertThat(first.<String>json("$.data.notifications[0].type")).isEqualTo("order.placed");
        assertThat(first.<String>json("$.data.notifications[0].link")).isEqualTo("/orders/" + n);
        assertThat(first.<String>json("$.data.notifications[0].body")).startsWith("Your order #" + n + " has been placed successfully");
        assertThat(first.<Object>json("$.data.notifications[0].readAt")).isNull();

        staff(manager, n, "accept");
        staff(manager, n, "start-preparing");
        staff(manager, n, "ready");
        assertThat(fire(AuditActions.ORDER_HANDED_OVER, "order", orderId(n))).isEqualTo(1);

        assertThat(types(asha)).containsExactly("order.handed_over", "order.ready", "order.preparing", "order.accepted", "order.placed");
        assertThat(titles(asha)).contains("Order #" + n + " accepted", "Order #" + n + " is being prepared", "Order #" + n + " is ready",
                "Order #" + n + " handed over");
        assertThat(unread(asha)).isEqualTo(5);
        // The other customer sees nothing, and no name or phone number is stored in the text.
        assertThat(titles(bala)).isEmpty();
        assertThat(unread(bala)).isZero();
        assertThat(jdbc.queryForList("select payload::text from notifications where category <> 'STAFF_ALERT'", String.class))
                .allSatisfy(p -> assertThat(p).doesNotContain("Asha").doesNotContain("9876543210"));
        assertThat(customerRows()).isEqualTo(5);
    }

    @Test
    void theSameEventNeverNotifiesTwiceEvenAfterTheCustomerDeletedIt() {
        long n = placeOrder(asha);
        UUID order = orderId(n);
        assertThat(fire(AuditActions.ORDER_PLACED, "order", order)).isZero(); // already stored by the real event
        assertThat(fire(AuditActions.ORDER_ACCEPTED, "order", order)).isEqualTo(1);
        assertThat(fire(AuditActions.ORDER_ACCEPTED, "order", order)).isZero(); // a retry
        assertThat(titles(asha)).hasSize(2);

        assertThat(asha.delete(MINE + "/" + firstId(asha)).status()).isEqualTo(200);
        assertThat(titles(asha)).containsExactly("Order #" + n + " placed");
        assertThat(fire(AuditActions.ORDER_ACCEPTED, "order", order)).isZero(); // a replay does not bring it back
        assertThat(titles(asha)).containsExactly("Order #" + n + " placed");
    }

    @Test
    void cancellingAndRejectingAreToldToTheCustomer() {
        long cancelled = placeOrder(asha);
        assertThat(asha.post("/api/v1/customers/me/orders/" + cancelled + "/cancel", "{\"reason\":\"Ordered by mistake\"}").status()).isEqualTo(200);
        assertThat(titles(asha).getFirst()).isEqualTo("Order #" + cancelled + " cancelled");

        long rejected = placeOrder(asha);
        assertThat(fire(AuditActions.ORDER_REJECTED, "order", orderId(rejected))).isEqualTo(1);
        var top = asha.get(MINE);
        assertThat(top.<String>json("$.data.notifications[0].title")).isEqualTo("Order #" + rejected + " could not be accepted");
        assertThat(top.<String>json("$.data.notifications[0].body")).contains("could not accept your order");
    }

    @Test
    void anOrderWithoutACustomerAccountNotifiesNobody() {
        UUID staffOrder = fx.order(null, Instant.now(), "PLACED", "SELF_PICKUP", "PAY_AT_PICKUP", dish, "Fixture Lassi", "80.00", 2, "0.00");
        assertThat(fire(AuditActions.ORDER_ACCEPTED, "order", staffOrder)).isZero();
        assertThat(fire(AuditActions.ORDER_ACCEPTED, "order", UUID.randomUUID())).isZero(); // a record that no longer exists
        assertThat(customerRows()).isZero();
    }

    // ================================================================== payments and refunds

    @Test
    void paymentsAndRefundsNotifyTheOrdersCustomer() {
        UUID order = fx.order(customerId("9876543210"), Instant.now(), "PLACED", "SELF_PICKUP", "ONLINE", dish, "Fixture Lassi", "270.00", 2, "0.00");
        UUID payment = fx.orderPayment(order, "RAZORPAY", "CAPTURED", "540.00", "0.00", Instant.now(), null);
        assertThat(fire(AuditActions.PAYMENT_CAPTURED, "payment", payment)).isEqualTo(1);
        var paid = asha.get(MINE);
        assertThat(paid.<String>json("$.data.notifications[0].title")).startsWith("Payment received for order #");
        assertThat(paid.<String>json("$.data.notifications[0].body")).isEqualTo("Your payment of ₹540 was successful.");

        fx.refund(payment, "540.00", "PROCESSED", Instant.now());
        UUID refund = jdbc.queryForObject("select id from refunds where payment_id = ?", UUID.class, payment);
        assertThat(fire(AuditActions.PAYMENT_REFUND_REQUESTED, "refund", refund)).isEqualTo(1);
        assertThat(fire(AuditActions.PAYMENT_REFUND_PROCESSED, "refund", refund)).isEqualTo(1);
        assertThat(types(asha)).containsExactly("payment.refund_processed", "payment.refund_requested", "payment.captured");
        assertThat(asha.get(MINE).<String>json("$.data.notifications[0].body")).startsWith("₹540 has been refunded.");
        assertThat(titles(bala)).isEmpty();
    }

    // ================================================================== table bookings (real events)

    @Test
    void aBookingIsConfirmedAtOnceOrAfterApprovalAndADeclineIsExplained() {
        openTableBooking();
        long small = book(asha, 12, 2);
        var confirmed = asha.get(MINE);
        assertThat(confirmed.<String>json("$.data.notifications[0].title")).isEqualTo("Booking #" + small + " confirmed");
        assertThat(confirmed.<String>json("$.data.notifications[0].body")).startsWith("Your table booking for 2 guests on ").endsWith("at 12:00 PM is confirmed.");
        assertThat(confirmed.<String>json("$.data.notifications[0].link")).isEqualTo("/bookings/" + small);
        assertThat(confirmed.<String>json("$.data.notifications[0].topic")).isEqualTo("TABLE_BOOKINGS");

        long large = book(asha, 14, 7); // above six guests: needs approval
        var pending = asha.get(MINE);
        assertThat(pending.<String>json("$.data.notifications[0].title")).isEqualTo("Booking request #" + large + " received");
        assertThat(pending.<String>json("$.data.notifications[0].body")).contains("it is not confirmed yet");
        assertThat(manager.post("/api/v1/admin/table-bookings/" + large + "/approve", "{}").status()).isEqualTo(200);
        assertThat(titles(asha).getFirst()).isEqualTo("Booking #" + large + " confirmed");

        long other = book(bala, 16, 7);
        var declined = manager.post("/api/v1/admin/table-bookings/" + other + "/decline", "{\"reason\":\"Private event that evening\"}");
        assertThat(declined.status()).as(declined.body()).isEqualTo(200);
        assertThat(titles(bala)).containsExactly("Booking #" + other + " could not be confirmed", "Booking request #" + other + " received");
        // The reason staff typed is not copied into the customer's notification.
        assertThat(bala.get(MINE).<String>json("$.data.notifications[0].body")).doesNotContain("Private event");
        assertThat(titles(asha)).hasSize(3);
    }

    // ================================================================== party hall

    @Test
    void hallEnquiryQuotationAndConfirmationSayClearlyWhatIsAndIsNotABooking() {
        UUID enquiry = fx.hallEnquiry(customerId("9876543210"), "+919876543210", LocalDate.now(IST).plusDays(20), 15, "QUOTED", "25000.00", Instant.now());
        assertThat(fire(AuditActions.HALL_ENQUIRY_CREATED, "party_hall_booking", enquiry)).isEqualTo(1);
        assertThat(fire(AuditActions.HALL_QUOTED, "party_hall_booking", enquiry)).isEqualTo(1);
        assertThat(fire(AuditActions.HALL_CONFIRMED, "party_hall_booking", enquiry)).isEqualTo(1);
        var page = asha.get(MINE);
        assertThat(page.<List<String>>json("$.data.notifications[*].type")).containsExactly("party_hall.confirmed", "party_hall.quoted", "party_hall.enquiry_created");
        assertThat(page.<String>json("$.data.notifications[2].body")).endsWith("An enquiry is not a confirmed booking until the restaurant confirms it.");
        assertThat(page.<String>json("$.data.notifications[1].body")).contains("quotation of ₹25,000").contains("not a confirmed booking");
        assertThat(page.<String>json("$.data.notifications[0].title")).startsWith("Party hall booking confirmed");
        assertThat(page.<String>json("$.data.notifications[0].link")).startsWith("/party-hall/enquiries/");
        assertThat(page.<String>json("$.data.notifications[0].topic")).isEqualTo("PARTY_HALL");
    }

    // ================================================================== reading, marking, deleting: own only

    @Test
    void aCustomerReadsMarksAndDeletesOnlyTheirOwn() {
        long n = placeOrder(asha);
        staff(manager, n, "accept");
        String newest = firstId(asha);
        assertThat(unread(asha)).isEqualTo(2);

        var read = asha.post(MINE + "/" + newest + "/read", null);
        assertThat(read.status()).isEqualTo(200);
        assertThat(read.<Integer>json("$.data.unread")).isEqualTo(1);
        assertThat(asha.get(MINE).<Object>json("$.data.notifications[0].readAt")).isNotNull();
        assertThat(asha.get(MINE + "?unreadOnly=true").<List<String>>json("$.data.notifications[*].title")).containsExactly("Order #" + n + " placed");

        // Another customer cannot see, read or delete it: for them it does not exist.
        assertThat(bala.post(MINE + "/" + newest + "/read", null).status()).isEqualTo(404);
        assertThat(bala.delete(MINE + "/" + newest).status()).isEqualTo(404);
        assertThat(bala.get(MINE).<Integer>json("$.data.total")).isZero();
        // Nor can staff use the customer endpoints, or a visitor who is not signed in.
        assertThat(manager.get(MINE).status()).isEqualTo(403);
        assertThat(client().get(MINE).status()).isEqualTo(401);
        // A customer cannot open the staff inbox either.
        assertThat(asha.get("/api/v1/admin/notifications").status()).isEqualTo(403);

        assertThat(asha.post(MINE + "/read-all", null).<Integer>json("$.data.unread")).isZero();
        assertThat(unread(asha)).isZero();

        var deleted = asha.delete(MINE + "/" + newest);
        assertThat(deleted.status()).isEqualTo(200);
        assertThat(titles(asha)).containsExactly("Order #" + n + " placed");
        assertThat(asha.delete(MINE + "/" + newest).status()).isEqualTo(404); // already gone
        assertThat(asha.post(MINE + "/" + UUID.randomUUID() + "/read", null).status()).isEqualTo(404);
    }

    @Test
    void theListIsPagedAndFilteredByKind() {
        long n = placeOrder(asha);
        staff(manager, n, "accept");
        openTableBooking();
        book(asha, 12, 2);
        assertThat(asha.get(MINE + "?filter=ORDERS").<List<String>>json("$.data.notifications[*].topic")).containsExactly("ORDERS", "ORDERS");
        assertThat(asha.get(MINE + "?filter=BOOKINGS").<List<String>>json("$.data.notifications[*].topic")).containsExactly("TABLE_BOOKINGS");
        assertThat(asha.get(MINE + "?filter=OFFERS").<Integer>json("$.data.total")).isZero();
        var page = asha.get(MINE + "?size=2&page=1");
        assertThat(page.<Integer>json("$.data.total")).isEqualTo(3);
        assertThat(page.<Integer>json("$.data.totalPages")).isEqualTo(2);
        assertThat(page.<List<?>>json("$.data.notifications")).hasSize(1);
        assertThat(page.<Integer>json("$.data.unread")).isEqualTo(3); // the badge counts everything, whatever the filter
    }

    // ================================================================== preferences and the restaurant's switches

    @Test
    void preferencesDefaultToUpdatesOnAndPromotionsOffAndAreRespected() {
        var prefs = asha.get(MINE + "/preferences");
        assertThat(prefs.status()).isEqualTo(200);
        List<Map<String, Object>> all = prefs.json("$.data.preferences");
        assertThat(all).hasSize(14);
        assertThat(all).filteredOn(p -> Boolean.TRUE.equals(p.get("promotional"))).hasSize(4).allSatisfy(p -> assertThat(p.get("enabled")).isEqualTo(false));
        assertThat(all).filteredOn(p -> Boolean.FALSE.equals(p.get("promotional"))).allSatisfy(p -> assertThat(p.get("enabled")).isEqualTo(true));
        assertThat(all).filteredOn(p -> "BOOKING_REMINDERS".equals(p.get("key"))).allSatisfy(p -> assertThat(p.get("sent")).isEqualTo(false));
        // Only in-app can deliver: nothing claims email, SMS or push.
        assertThat(prefs.<Boolean>json("$.data.channels.inApp")).isTrue();
        assertThat(prefs.<Boolean>json("$.data.channels.email")).isFalse();
        assertThat(prefs.<Boolean>json("$.data.channels.sms")).isFalse();
        assertThat(prefs.<Boolean>json("$.data.channels.push")).isFalse();

        optIn(asha, "ORDER_PREPARATION", false);
        long n = placeOrder(asha);
        staff(manager, n, "accept");          // switched off by the customer
        staff(manager, n, "start-preparing"); // switched off by the customer
        staff(manager, n, "ready");
        assertThat(types(asha)).containsExactly("order.ready", "order.placed");
        // Bala changed nothing and gets every step of his own order.
        long m = placeOrder(bala);
        staff(manager, m, "accept");
        assertThat(types(bala)).containsExactly("order.accepted", "order.placed");

        assertThat(asha.put(MINE + "/preferences", "{\"preferences\":[{\"key\":\"NOT_A_KEY\",\"enabled\":true}]}").status()).isEqualTo(400);
        assertThat(asha.put(MINE + "/preferences", "{\"preferences\":[]}").status()).isEqualTo(400);
        assertThat(auditRows("customer.notification_preferences_updated")).hasSize(1);
    }

    @Test
    void aTopicTheRestaurantSwitchedOffCreatesNothing() {
        var view = owner.get(ADMIN);
        assertThat(view.status()).isEqualTo(200);
        assertThat(view.<List<String>>json("$.data.topics[*].topic")).containsExactly("ORDERS", "TABLE_BOOKINGS", "PARTY_HALL", "OFFERS");
        assertThat(view.<List<Boolean>>json("$.data.topics[*].enabled")).containsOnly(true);
        assertThat(view.<Boolean>json("$.data.channels.email")).isFalse();

        // A Manager may look but not change; a customer may do neither.
        assertThat(manager.get(ADMIN).status()).isEqualTo(200);
        assertThat(manager.put(ADMIN + "/topics", "{\"topics\":[{\"topic\":\"ORDERS\",\"enabled\":false}]}").status()).isEqualTo(403);
        assertThat(asha.get(ADMIN).status()).isEqualTo(403);

        var off = owner.put(ADMIN + "/topics", "{\"topics\":[{\"topic\":\"ORDERS\",\"enabled\":false}]}");
        assertThat(off.status()).as(off.body()).isEqualTo(200);
        assertThat(off.<Boolean>json("$.data.topics[0].enabled")).isFalse();
        long n = placeOrder(asha);
        staff(manager, n, "accept");
        assertThat(titles(asha)).isEmpty();
        // The customer's settings page says the restaurant has paused it.
        List<Map<String, Object>> prefs = asha.get(MINE + "/preferences").json("$.data.preferences");
        assertThat(prefs).filteredOn(p -> "ORDERS".equals(p.get("topic"))).allSatisfy(p -> assertThat(p.get("paused")).isEqualTo(true));
        assertThat(prefs).filteredOn(p -> "TABLE_BOOKINGS".equals(p.get("topic"))).allSatisfy(p -> assertThat(p.get("paused")).isEqualTo(false));

        owner.put(ADMIN + "/topics", "{\"topics\":[{\"topic\":\"ORDERS\",\"enabled\":true}]}");
        staff(manager, n, "start-preparing");
        assertThat(titles(asha)).containsExactly("Order #" + n + " is being prepared");
        assertThat(auditRows("notifications.customer_settings_updated")).hasSize(2);
    }

    // ================================================================== offers and announcements: consent

    @Test
    void anAnnouncementReachesOnlyCustomersWhoOptedInToThatKind() {
        optIn(asha, "OFFERS", true);
        String offer = "{\"kind\":\"OFFERS\",\"title\":\"Weekend special\",\"message\":\"A test offer written by the Owner.\",\"link\":\"/menu\"}";
        assertThat(manager.post(ADMIN + "/announcements", offer).status()).isEqualTo(403); // Owner only
        var sent = owner.post(ADMIN + "/announcements", offer);
        assertThat(sent.status()).as(sent.body()).isEqualTo(201);
        assertThat(sent.<Integer>json("$.data.announcements[0].recipients")).isEqualTo(1);
        assertThat(sent.<String>json("$.data.announcements[0].title")).isEqualTo("Weekend special");

        var mine = asha.get(MINE + "?filter=OFFERS");
        assertThat(mine.<List<String>>json("$.data.notifications[*].title")).containsExactly("Weekend special");
        assertThat(mine.<String>json("$.data.notifications[0].topic")).isEqualTo("OFFERS");
        assertThat(mine.<String>json("$.data.notifications[0].link")).isEqualTo("/menu");
        assertThat(titles(bala)).isEmpty(); // never opted in
        assertThat(jdbc.queryForObject("select count(*) from notifications where category = 'MARKETING'", Long.class)).isEqualTo(1);

        // Opting in to offers is not opting in to new dishes.
        var dishes = owner.post(ADMIN + "/announcements", "{\"kind\":\"NEW_DISHES\",\"title\":\"New on the menu\",\"message\":\"A test message.\"}");
        assertThat(dishes.<Integer>json("$.data.announcements[0].recipients")).isZero();
        assertThat(titles(asha)).containsExactly("Weekend special");
        // Withdrawing consent stops the next one.
        optIn(asha, "OFFERS", false);
        assertThat(owner.post(ADMIN + "/announcements", offer).<Integer>json("$.data.announcements[0].recipients")).isZero();
        assertThat(titles(asha)).containsExactly("Weekend special");
        assertThat(owner.get(ADMIN).<List<Map<String, Object>>>json("$.data.audiences"))
                .filteredOn(a -> "OFFERS".equals(a.get("kind"))).allSatisfy(a -> assertThat(a.get("optedIn")).isEqualTo(0));
    }

    @Test
    void anAnnouncementIsValidatedAndRefusedWhileOffersAreSwitchedOff() {
        assertThat(owner.post(ADMIN + "/announcements", "{\"kind\":\"OFFERS\",\"title\":\"\",\"message\":\"x\"}").status()).isEqualTo(400);
        assertThat(owner.post(ADMIN + "/announcements", "{\"kind\":\"SALE\",\"title\":\"t\",\"message\":\"x\"}").status()).isEqualTo(400);
        assertThat(owner.post(ADMIN + "/announcements", "{\"kind\":\"OFFERS\",\"title\":\"t\",\"message\":\"x\",\"link\":\"https://example.com\"}").status()).isEqualTo(400);
        optIn(asha, "ANNOUNCEMENTS", true);
        owner.put(ADMIN + "/topics", "{\"topics\":[{\"topic\":\"OFFERS\",\"enabled\":false}]}");
        var refused = owner.post(ADMIN + "/announcements", "{\"kind\":\"ANNOUNCEMENTS\",\"title\":\"Closed on Monday\",\"message\":\"A test notice.\"}");
        assertThat(refused.status()).isEqualTo(400);
        assertThat(refused.body()).contains("switched off");
        assertThat(titles(asha)).isEmpty();
        assertThat(jdbc.queryForObject("select count(*) from customer_announcements", Long.class)).isZero();
    }
}
