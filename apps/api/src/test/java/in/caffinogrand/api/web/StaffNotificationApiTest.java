package in.caffinogrand.api.web;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditRecorded;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CaffinoAuthentication;
import in.caffinogrand.api.notifications.staff.StaffNotificationService;
import in.caffinogrand.api.notifications.staff.StaffNotificationsHandler;
import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.BusinessFixtures;
import in.caffinogrand.api.support.WebIntegrationTest;
import in.caffinogrand.api.users.domain.UserType;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Phase 10 staff notifications end to end: real events (a customer placing an order, staff accepting
 * it) create stored notifications for the right staff, once; they are delivered live to connected
 * staff and kept for staff who are offline; each person reads, counts and marks only their own; and
 * preferences and permissions decide who receives what.
 */
class StaffNotificationApiTest extends WebIntegrationTest {

    static final String NOTIFICATIONS = "/api/v1/admin/notifications";

    @Autowired
    StaffNotificationService service;
    @Autowired
    StaffNotificationsHandler live;

    BusinessFixtures fx;
    UUID dish;
    ApiClient owner, manager, kitchen;
    UUID ownerUser, managerUser, kitchenUser;

    @BeforeEach
    void staffAndMenu() {
        fx = new BusinessFixtures(jdbc);
        dish = fx.dish(fx.category("Fixture Dishes"), "Fixture Lassi", "80.00");
        jdbc.update("update restaurant_settings set accepting_orders = true");
        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
        owner = loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
        manager = loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
        kitchen = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
        ownerUser = userId("owner@caffino.test");
        managerUser = userId("manager@caffino.test");
        kitchenUser = userId("kitchen@caffino.test");
    }

    @AfterEach
    void clean() {
        jdbc.execute("""
                TRUNCATE booking_payments, refunds, payment_transactions, payments, coupon_redemptions, orders, table_bookings,
                         party_hall_bookings, payment_reconciliation_reports, menu_items, food_categories CASCADE""");
        jdbc.update("update restaurant_settings set accepting_orders = false");
    }

    // ------------------------------------------------------------------ helpers

    private UUID userId(String email) {
        return jdbc.queryForObject("select id from users where email = ?", UUID.class, email);
    }

    private long placeOrder(ApiClient customer) {
        var res = customer.post("/api/v1/customers/me/orders",
                "{\"lines\":[{\"menuItemId\":\"" + dish + "\",\"addOnIds\":[],\"quantity\":2}],\"customerName\":\"Asha Rao\","
                        + "\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":160.00}",
                Map.of("Idempotency-Key", UUID.randomUUID().toString()));
        assertThat(res.status()).as(res.body()).isEqualTo(201);
        return ((Number) res.json("$.data.orderNumber")).longValue();
    }

    private static List<String> titles(ApiClient staff) {
        return staff.get(NOTIFICATIONS).json("$.data.notifications[*].title");
    }

    private static int unread(ApiClient staff) {
        return staff.get(NOTIFICATIONS + "/unread-count").json("$.data.unread");
    }

    private long stored() {
        // Staff rows only: since V18 the customer who placed the order gets an in-app notification of their own (category ORDER_UPDATES).
        return jdbc.queryForObject("select count(*) from notifications where channel = 'IN_APP' and category = 'STAFF_ALERT'", Long.class);
    }

    private AuditRecorded event(String action, ActorType actor, UUID actorUser, String entityType, UUID entityId, Map<String, ?> details) {
        return new AuditRecorded(UUID.randomUUID(), AuditEvent.of(action, actor, actorUser, entityType, entityId, details));
    }

    private static WebSocketSession socket(String id, UUID userId) {
        WebSocketSession s = mock(WebSocketSession.class);
        when(s.getId()).thenReturn(id);
        when(s.isOpen()).thenReturn(true);
        when(s.getPrincipal()).thenReturn(new CaffinoAuthentication(
                new AuthPrincipal(userId, UserType.STAFF, UUID.randomUUID(), "Staff", "staff@caffino.test", List.of("OWNER"), List.of("orders.view"))));
        return s;
    }

    // ================================================================== real events

    @Test
    void aNewOrderNotifiesEveryoneWhoMaySeeOrdersOnce() {
        ApiClient customer = loggedInCustomer("9876543210");
        long number = placeOrder(customer);

        for (ApiClient staff : List.of(owner, manager, kitchen)) {
            assertThat(titles(staff)).containsExactly("New order #" + number);
            assertThat(unread(staff)).isEqualTo(1);
        }
        var n = owner.get(NOTIFICATIONS);
        assertThat(n.<String>json("$.data.notifications[0].topic")).isEqualTo("ORDERS");
        assertThat(n.<String>json("$.data.notifications[0].type")).isEqualTo("order.placed");
        assertThat(n.<String>json("$.data.notifications[0].body")).isEqualTo("Self pickup · 2 items · ₹160 · Pay at pickup");
        assertThat(n.<String>json("$.data.notifications[0].link")).isEqualTo("/admin/orders");
        assertThat(n.<Object>json("$.data.notifications[0].readAt")).isNull();
        // No customer name or phone number in the stored text.
        assertThat(jdbc.queryForList("select payload::text from notifications", String.class))
                .allSatisfy(p -> assertThat(p).doesNotContain("Asha").doesNotContain("9876543210"));
        // Stored once per recipient, tied to the order, never from the browser.
        assertThat(stored()).isEqualTo(3);
        assertThat(jdbc.queryForObject("select count(distinct related_entity_id) from notifications where related_entity_type = 'order'", Long.class)).isEqualTo(1);
    }

    @Test
    void theStaffMemberWhoActedIsNotNotifiedAboutTheirOwnAction() {
        long number = placeOrder(loggedInCustomer("9876543210"));
        assertThat(manager.post("/api/v1/admin/orders/" + number + "/accept", null).status()).isEqualTo(200);

        assertThat(titles(owner)).containsExactly("Order #" + number + " accepted", "New order #" + number);
        assertThat(titles(kitchen)).containsExactly("Order #" + number + " accepted", "New order #" + number);
        assertThat(titles(manager)).containsExactly("New order #" + number); // the manager accepted it

        assertThat(kitchen.post("/api/v1/admin/orders/" + number + "/start-preparing", null).status()).isEqualTo(200);
        assertThat(kitchen.post("/api/v1/admin/orders/" + number + "/ready", null).status()).isEqualTo(200);
        assertThat(titles(owner).getFirst()).isEqualTo("Order #" + number + " is ready");
        assertThat(titles(kitchen)).doesNotContain("Order #" + number + " is ready");

        // Cash collected at the counter: a payment notification for staff who may see payments, not for the kitchen.
        assertThat(manager.post("/api/v1/admin/orders/" + number + "/payments/counter", "{\"amount\":160.00,\"method\":\"CASH\"}").status()).isEqualTo(200);
        assertThat(titles(owner).getFirst()).isEqualTo("Payment received for order #" + number);
        assertThat(owner.get(NOTIFICATIONS).<String>json("$.data.notifications[0].body")).isEqualTo("₹160 collected at the counter (cash).");
        assertThat(owner.get(NOTIFICATIONS).<String>json("$.data.notifications[0].topic")).isEqualTo("PAYMENTS");
        assertThat(titles(kitchen)).noneMatch(t -> t.startsWith("Payment received"));
    }

    // ================================================================== idempotency

    @Test
    void aRepeatedEventNeverNotifiesTwice() {
        UUID customer = fx.customer("+919876543210", "Asha Rao", Instant.now());
        UUID order = fx.order(customer, Instant.now(), "PLACED", "SELF_PICKUP", "ONLINE", dish, "Fixture Lassi", "80.00", 2, "0");
        UUID payment = fx.orderPayment(order, "RAZORPAY", "CAPTURED", "160.00", "0", Instant.now(), null);

        // The same verified event delivered three times (a replayed webhook, a retried request): each with its own audit entry.
        assertThat(service.notifyStaff(event(AuditActions.PAYMENT_CAPTURED, ActorType.SYSTEM, null, "payment", payment, Map.of()))).isEqualTo(2);
        assertThat(service.notifyStaff(event(AuditActions.PAYMENT_CAPTURED, ActorType.SYSTEM, null, "payment", payment, Map.of()))).isZero();
        assertThat(service.notifyStaff(event(AuditActions.PAYMENT_CAPTURED, ActorType.SYSTEM, null, "payment", payment, Map.of()))).isZero();
        assertThat(stored()).isEqualTo(2); // owner and manager; the kitchen has no payments.view
        assertThat(titles(owner)).containsExactly("Payment received for order #" + orderNumber(order));
        assertThat(owner.get(NOTIFICATIONS).<String>json("$.data.notifications[0].body")).isEqualTo("₹160 paid online.");
        assertThat(titles(kitchen)).isEmpty();

        // A different event for the same payment is a different notification.
        UUID refund = jdbc.queryForObject("""
                insert into refunds (payment_id, amount, status, reason, idempotency_key, source, processed_at)
                values (?, 60.00, 'PROCESSED', 'Fixture refund', ?, 'ORDER_REJECTED', now()) returning id""", UUID.class, payment, UUID.randomUUID().toString());
        assertThat(service.notifyStaff(event(AuditActions.PAYMENT_REFUND_PROCESSED, ActorType.SYSTEM, null, "refund", refund, Map.of()))).isEqualTo(2);
        assertThat(service.notifyStaff(event(AuditActions.PAYMENT_REFUND_PROCESSED, ActorType.SYSTEM, null, "refund", refund, Map.of()))).isZero();
        assertThat(titles(owner).getFirst()).isEqualTo("Refund completed for order #" + orderNumber(order));
        assertThat(owner.get(NOTIFICATIONS).<String>json("$.data.notifications[0].body")).isEqualTo("₹60 was refunded.");
    }

    private long orderNumber(UUID orderId) {
        return jdbc.queryForObject("select order_number from orders where id = ?", Long.class, orderId);
    }

    @Test
    void eventsThatAreNotWorthANotificationCreateNone() {
        UUID customer = fx.customer("+919876543210", "Asha Rao", Instant.now());
        UUID order = fx.order(customer, Instant.now(), "PLACED", "SELF_PICKUP", "PAY_AT_PICKUP", dish, "Fixture Lassi", "80.00", 1, "0");
        assertThat(service.notifyStaff(event(AuditActions.STAFF_LOGIN, ActorType.STAFF, ownerUser, "staff", null, Map.of()))).isZero();
        assertThat(service.notifyStaff(event(AuditActions.MENU_ITEM_UPDATED, ActorType.STAFF, ownerUser, "menu_item", dish, Map.of()))).isZero();
        assertThat(service.notifyStaff(event(AuditActions.ORDER_HANDOVER_FAILED, ActorType.STAFF, ownerUser, "order", order, Map.of()))).isZero();
        // A reconciliation run without issues is not news; one with issues goes to the Owner only.
        assertThat(service.notifyStaff(event(AuditActions.PAYMENT_RECONCILED, ActorType.SYSTEM, null, "payment_reconciliation_report", UUID.randomUUID(), Map.of("issues", 0)))).isZero();
        assertThat(service.notifyStaff(event(AuditActions.PAYMENT_RECONCILED, ActorType.SYSTEM, null, "payment_reconciliation_report", UUID.randomUUID(), Map.of("issues", 2)))).isEqualTo(1);
        assertThat(titles(owner)).containsExactly("Payment reconciliation found 2 issues");
        assertThat(titles(manager)).isEmpty();
        // An event about a record that does not exist is dropped, not invented.
        assertThat(service.notifyStaff(event(AuditActions.ORDER_PLACED, ActorType.CUSTOMER, null, "order", UUID.randomUUID(), Map.of()))).isZero();
    }

    @Test
    void bookingAndPartyHallEventsUseTheStoredRecord() {
        UUID customer = fx.customer("+919876543210", "Asha Rao", Instant.now());
        UUID pending = fx.tableBooking(customer, "+919876543210", Instant.parse("2026-12-05T14:00:00Z"), 4, "PENDING_APPROVAL", Instant.now());
        UUID confirmed = fx.tableBooking(customer, "+919876543211", Instant.parse("2026-12-06T07:30:00Z"), 1, "CONFIRMED", Instant.now());
        UUID enquiry = fx.hallEnquiry(customer, "+919876543210", LocalDate.of(2026, 12, 20), 80, "REQUESTED", null, Instant.now());

        service.notifyStaff(event(AuditActions.TABLE_BOOKING_CREATED, ActorType.CUSTOMER, null, "table_booking", pending, Map.of()));
        service.notifyStaff(event(AuditActions.TABLE_BOOKING_CREATED, ActorType.CUSTOMER, null, "table_booking", confirmed, Map.of()));
        service.notifyStaff(event(AuditActions.TABLE_BOOKING_CANCELLED, ActorType.CUSTOMER, null, "table_booking", confirmed, Map.of()));
        service.notifyStaff(event(AuditActions.HALL_ENQUIRY_CREATED, ActorType.CUSTOMER, null, "party_hall_booking", enquiry, Map.of()));
        // Two advances recorded on the same enquiry are two notifications (each has its own audit entry).
        service.notifyStaff(event(AuditActions.HALL_PAYMENT_RECORDED, ActorType.STAFF, managerUser, "party_hall_booking", enquiry, Map.of("amount", "10000.00", "method", "UPI_MANUAL")));
        service.notifyStaff(event(AuditActions.HALL_PAYMENT_RECORDED, ActorType.STAFF, managerUser, "party_hall_booking", enquiry, Map.of("amount", "125000.50", "method", "BANK_TRANSFER")));

        long pendingNumber = jdbc.queryForObject("select booking_number from table_bookings where id = ?", Long.class, pending);
        long confirmedNumber = jdbc.queryForObject("select booking_number from table_bookings where id = ?", Long.class, confirmed);
        long enquiryNumber = jdbc.queryForObject("select enquiry_number from party_hall_bookings where id = ?", Long.class, enquiry);
        List<Map<String, Object>> all = owner.get(NOTIFICATIONS).json("$.data.notifications");
        assertThat(all).extracting(n -> n.get("title") + " | " + n.get("body")).containsExactlyInAnyOrder(
                "Booking #" + pendingNumber + " is awaiting approval | 5 Dec, 7:30 PM · 4 guests",   // India time, not UTC
                "New table booking #" + confirmedNumber + " | 6 Dec, 1:00 PM · 1 guest",
                "Booking #" + confirmedNumber + " cancelled | 6 Dec, 1:00 PM · 1 guest",
                "New party hall enquiry #" + enquiryNumber + " | Birthday · 20 Dec 2026 · 80 guests",
                "Payment received for enquiry #" + enquiryNumber + " | ₹10,000 recorded (UPI).",
                "Payment received for enquiry #" + enquiryNumber + " | ₹1,25,000.50 recorded (bank transfer).");
        assertThat(all).extracting(n -> n.get("link")).containsOnly("/admin/bookings", "/admin/party-hall");
        // The manager recorded the payments, so only the booking and enquiry notifications reach them. The kitchen gets none of these.
        assertThat(titles(manager)).hasSize(4).noneMatch(t -> t.startsWith("Payment received"));
        assertThat(titles(kitchen)).isEmpty();
    }

    // ================================================================== delivery

    @Test
    void aConnectedStaffMemberGetsItLiveAndAnOfflineOneFindsItLater() throws Exception {
        WebSocketSession ownerSocket = socket("owner-socket", ownerUser);
        live.afterConnectionEstablished(ownerSocket);
        try {
            long number = placeOrder(loggedInCustomer("9876543210"));

            // Live: hello, then the stored notification with the new unread count.
            ArgumentCaptor<TextMessage> captor = ArgumentCaptor.forClass(TextMessage.class);
            verify(ownerSocket, times(2)).sendMessage(captor.capture());
            String pushed = captor.getAllValues().get(1).getPayload();
            assertThat(pushed).contains("\"type\":\"notification.created\"", "\"title\":\"New order #" + number + "\"", "\"unread\":1");
            String id = owner.get(NOTIFICATIONS).json("$.data.notifications[0].id");
            assertThat(pushed).contains(id); // what was pushed is the stored row

            // The manager and the kitchen were not connected: nothing was lost.
            assertThat(titles(manager)).containsExactly("New order #" + number);
            // It is still there after signing out and in again (a new session), and after the socket closes.
            assertThat(manager.post("/api/v1/auth/staff/logout", null).status()).isEqualTo(200);
            assertThat(manager.get(NOTIFICATIONS).status()).isEqualTo(401);
            ApiClient again = loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
            assertThat(titles(again)).containsExactly("New order #" + number);
            assertThat(unread(again)).isEqualTo(1);
        } finally {
            live.afterConnectionClosed(ownerSocket, CloseStatus.NORMAL);
        }
        // A delivery failure cannot lose a notification either: with nobody connected the next one is still stored.
        placeOrder(loggedInCustomer("9123456789"));
        assertThat(unread(owner)).isEqualTo(2);
    }

    // ================================================================== ownership and read state

    @Test
    void eachPersonReadsCountsAndMarksOnlyTheirOwn() {
        long first = placeOrder(loggedInCustomer("9876543210"));
        long second = placeOrder(loggedInCustomer("9123456789"));
        assertThat(titles(owner)).containsExactly("New order #" + second, "New order #" + first); // newest first
        String ownersFirst = owner.get(NOTIFICATIONS).json("$.data.notifications[1].id");
        String managersFirst = manager.get(NOTIFICATIONS).json("$.data.notifications[1].id");
        assertThat(ownersFirst).isNotEqualTo(managersFirst);

        // Marking one of your own as read.
        var read = owner.post(NOTIFICATIONS + "/" + ownersFirst + "/read", null);
        assertThat(read.status()).isEqualTo(200);
        assertThat(read.<Integer>json("$.data.unread")).isEqualTo(1);
        assertThat(owner.get(NOTIFICATIONS).<String>json("$.data.notifications[1].readAt")).isNotNull();
        assertThat(owner.post(NOTIFICATIONS + "/" + ownersFirst + "/read", null).<Integer>json("$.data.unread")).isEqualTo(1); // harmless to repeat
        assertThat(owner.get(NOTIFICATIONS + "?unreadOnly=true").<List<?>>json("$.data.notifications")).hasSize(1);
        assertThat(owner.get(NOTIFICATIONS + "?unreadOnly=true").<Integer>json("$.data.total")).isEqualTo(1);

        // Someone else's notification does not exist for you, and stays unread for them.
        assertThat(owner.post(NOTIFICATIONS + "/" + managersFirst + "/read", null).status()).isEqualTo(404);
        assertThat(kitchen.post(NOTIFICATIONS + "/" + ownersFirst + "/read", null).status()).isEqualTo(404);
        assertThat(owner.post(NOTIFICATIONS + "/" + UUID.randomUUID() + "/read", null).status()).isEqualTo(404);
        assertThat(unread(manager)).isEqualTo(2);
        assertThat(manager.get(NOTIFICATIONS).body()).doesNotContain(ownersFirst);

        // Mark all read touches only your own.
        assertThat(manager.post(NOTIFICATIONS + "/read-all", null).<Integer>json("$.data.unread")).isZero();
        assertThat(unread(manager)).isZero();
        assertThat(unread(kitchen)).isEqualTo(2);
        assertThat(unread(owner)).isEqualTo(1);

        // Paging.
        var page = kitchen.get(NOTIFICATIONS + "?size=1&page=1");
        assertThat(page.<Integer>json("$.data.totalPages")).isEqualTo(2);
        assertThat(page.<List<String>>json("$.data.notifications[*].title")).containsExactly("New order #" + first);
    }

    @Test
    void onlyStaffCanUseNotificationsAndNobodyCanCreateOne() {
        assertThat(client().get(NOTIFICATIONS).status()).isEqualTo(401);
        ApiClient customer = loggedInCustomer("9876543210");
        assertThat(customer.get(NOTIFICATIONS).status()).isEqualTo(403);
        assertThat(customer.get(NOTIFICATIONS + "/unread-count").status()).isEqualTo(403);
        assertThat(customer.post(NOTIFICATIONS + "/read-all", null).status()).isEqualTo(403);
        // There is no way to create a notification from a browser.
        assertThat(owner.post(NOTIFICATIONS, "{\"title\":\"Fake\",\"userId\":\"" + managerUser + "\"}").status()).isEqualTo(405);
        assertThat(owner.put(NOTIFICATIONS + "/" + UUID.randomUUID(), "{}").status()).isIn(404, 405);
        assertThat(stored()).isZero();
        assertThat(loggedInStaff("owner@caffino.test", OWNER_PASSWORD).withoutCsrf().post(NOTIFICATIONS + "/read-all", null).errorCode())
                .isEqualTo("CSRF_INVALID");
    }

    // ================================================================== preferences and permissions

    @Test
    void preferencesAreOwnAndOnlyForTopicsTheRoleReceives() {
        List<Map<String, Object>> ownerPrefs = owner.get(NOTIFICATIONS + "/preferences").json("$.data");
        assertThat(ownerPrefs).extracting(p -> p.get("topic") + " " + p.get("enabled") + " " + p.get("available"))
                .containsExactly("ORDERS true true", "PAYMENTS true true", "TABLE_BOOKINGS true true", "PARTY_HALL true true", "SYSTEM true true");
        List<Map<String, Object>> managerPrefs = manager.get(NOTIFICATIONS + "/preferences").json("$.data");
        assertThat(managerPrefs).filteredOn(p -> p.get("topic").equals("SYSTEM")).singleElement()
                .satisfies(p -> assertThat(p.get("available")).isEqualTo(false)); // system alerts are for the Owner
        List<Map<String, Object>> kitchenPrefs = kitchen.get(NOTIFICATIONS + "/preferences").json("$.data");
        assertThat(kitchenPrefs).filteredOn(p -> Boolean.TRUE.equals(p.get("available"))).extracting(p -> p.get("topic")).containsExactly("ORDERS");

        // The manager switches order notifications off; the owner is unaffected.
        var saved = manager.put(NOTIFICATIONS + "/preferences", "{\"preferences\":[{\"topic\":\"ORDERS\",\"enabled\":false}]}");
        assertThat(saved.status()).isEqualTo(200);
        assertThat(saved.<List<Map<String, Object>>>json("$.data")).filteredOn(p -> p.get("topic").equals("ORDERS")).singleElement()
                .satisfies(p -> assertThat(p.get("enabled")).isEqualTo(false));
        long number = placeOrder(loggedInCustomer("9876543210"));
        assertThat(titles(manager)).isEmpty();
        assertThat(titles(owner)).containsExactly("New order #" + number);
        assertThat(titles(kitchen)).containsExactly("New order #" + number);

        // Switching it back on applies to what happens next.
        manager.put(NOTIFICATIONS + "/preferences", "{\"preferences\":[{\"topic\":\"ORDERS\",\"enabled\":true}]}");
        long next = placeOrder(loggedInCustomer("9123456789"));
        assertThat(titles(manager)).containsExactly("New order #" + next);

        // A role cannot switch on a topic it may not see, or invent one.
        assertThat(kitchen.put(NOTIFICATIONS + "/preferences", "{\"preferences\":[{\"topic\":\"PAYMENTS\",\"enabled\":true}]}")
                .<String>json("$.error.fields[0].field")).isEqualTo("preferences[0].topic");
        assertThat(manager.put(NOTIFICATIONS + "/preferences", "{\"preferences\":[{\"topic\":\"SYSTEM\",\"enabled\":true}]}").status()).isEqualTo(400);
        assertThat(owner.put(NOTIFICATIONS + "/preferences", "{\"preferences\":[{\"topic\":\"GOSSIP\",\"enabled\":true}]}").errorCode()).isEqualTo("VALIDATION_FAILED");
        assertThat(owner.put(NOTIFICATIONS + "/preferences", "{\"preferences\":[]}").errorCode()).isEqualTo("VALIDATION_FAILED");
        assertThat(jdbc.queryForObject("select count(*) from staff_notification_preferences", Long.class)).isEqualTo(1);
    }

    @Test
    void inactiveStaffAreNotNotifiedAndLostPermissionsHideOldNotifications() {
        jdbc.update("update staff set active = false where user_id = ?", kitchenUser);
        long number = placeOrder(loggedInCustomer("9876543210"));
        assertThat(jdbc.queryForObject("select count(*) from notifications where user_id = ?", Long.class, kitchenUser)).isZero();
        assertThat(titles(owner)).containsExactly("New order #" + number);

        // The manager later loses access to orders: their old order notifications are no longer shown or counted.
        jdbc.update("""
                delete from role_permissions where role_id = (select id from roles where code = 'MANAGER')
                   and permission_id = (select id from permissions where code = 'orders.view')""");
        try {
            ApiClient reduced = loggedInStaff("manager@caffino.test", MANAGER_PASSWORD); // permissions are read at sign-in
            assertThat(titles(reduced)).isEmpty();
            assertThat(unread(reduced)).isZero();
            placeOrder(loggedInCustomer("9123456789"));
            assertThat(jdbc.queryForObject("select count(*) from notifications where user_id = ?", Long.class, managerUser)).isEqualTo(1);
        } finally {
            jdbc.update("""
                    insert into role_permissions (role_id, permission_id)
                    select r.id, p.id from roles r, permissions p where r.code = 'MANAGER' and p.code = 'orders.view'""");
        }
    }
}
