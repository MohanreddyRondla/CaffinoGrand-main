package in.caffinogrand.api.web;

import in.caffinogrand.api.payments.domain.PaymentReconciliationReport;
import in.caffinogrand.api.payments.service.PaymentReconciliationService;
import in.caffinogrand.api.payments.service.RazorpayWebhookService;
import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.FakeRazorpay;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Phase 9: Razorpay online payments end to end against an in-process fake Razorpay API (no network, no
 * real keys): food order checkout, Checkout result verification, webhooks (signature, duplicates, delays,
 * out-of-order), retries, unpaid-order expiry, refunds (automatic and staff, partial, duplicate-safe),
 * reconciliation, party hall advance and balance, permissions and audit.
 */
class RazorpayPaymentsApiTest extends WebIntegrationTest {

    static final FakeRazorpay FAKE = FakeRazorpay.get();
    static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    static final String ORDERS = "/api/v1/customers/me/orders";
    static final String HOOK = "/api/v1/webhooks/razorpay";

    @DynamicPropertySource
    static void razorpay(DynamicPropertyRegistry r) {
        r.add("caffino.razorpay.enabled", () -> "true");
        r.add("caffino.razorpay.key-id", () -> FakeRazorpay.KEY_ID);
        r.add("caffino.razorpay.key-secret", () -> FakeRazorpay.KEY_SECRET);
        r.add("caffino.razorpay.webhook-secret", () -> FakeRazorpay.WEBHOOK_SECRET);
        r.add("caffino.razorpay.api-base-url", FAKE::baseUrl);
    }

    @Autowired
    PaymentReconciliationService reconciliation;

    UUID lassi;

    @BeforeEach
    void seed() {
        FAKE.reset();
        UUID cat = jdbc.queryForObject("insert into food_categories (name, slug, sort_order) values ('Test Dishes', 'test-dishes', 1) returning id", UUID.class);
        lassi = jdbc.queryForObject("""
                insert into menu_items (category_id, name, slug, diet_type, base_price, available)
                values (?, 'Test Lassi', 'test-lassi', 'VEG', 80.00, true) returning id""", UUID.class, cat);
        jdbc.update("update restaurant_settings set accepting_orders = true, online_payment_enabled = true");
    }

    @AfterEach
    void clean() {
        jdbc.execute("""
                TRUNCATE payment_webhook_events, refunds, payment_transactions, payments, payment_reconciliation_reports,
                         booking_payments, party_hall_bookings, party_hall_packages, coupon_redemptions, orders,
                         menu_items, food_categories, business_hours CASCADE""");
        jdbc.update("update restaurant_settings set accepting_orders = false, online_payment_enabled = true, hall_hold_hours = null, "
                + "hall_advance_type = null, hall_advance_value = null");
        jdbc.update("update party_halls set min_guests = null, max_guests = null");
    }

    // ------------------------------------------------------------------ helpers

    ApiClient customer() {
        return loggedInCustomer("9876543210");
    }

    long placeOnline(ApiClient c) {
        String body = "{\"lines\":[{\"menuItemId\":\"" + lassi + "\",\"addOnIds\":[],\"quantity\":2}],\"customerName\":\"Asha Rao\","
                + "\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"ONLINE\",\"expectedTotal\":160.00}";
        var r = c.post(ORDERS, body, Map.of("Idempotency-Key", UUID.randomUUID().toString()));
        assertThat(r.status()).as(r.body()).isEqualTo(201);
        assertThat(r.<String>json("$.data.status")).isEqualTo("PENDING_PAYMENT");
        return ((Number) r.json("$.data.orderNumber")).longValue();
    }

    ApiClient.Response checkout(ApiClient c, long n) {
        return c.post(ORDERS + "/" + n + "/payment/checkout", null);
    }

    String providerOrder(long n) {
        return jdbc.queryForObject("select p.razorpay_order_id from payments p join orders o on o.id = p.order_id where o.order_number = ?",
                String.class, n);
    }

    static String verifyBody(String orderId, String paymentId, String signature) {
        return "{\"razorpayOrderId\":\"" + orderId + "\",\"razorpayPaymentId\":\"" + paymentId + "\",\"razorpaySignature\":\"" + signature + "\"}";
    }

    ApiClient.Response verify(ApiClient c, long n, String orderId, String paymentId) {
        return c.post(ORDERS + "/" + n + "/payment/verify", verifyBody(orderId, paymentId, FakeRazorpay.checkoutSignature(orderId, paymentId)));
    }

    int webhook(String body, String eventId, String signature) {
        try {
            var builder = post(HOOK).contentType(MediaType.APPLICATION_JSON).content(body.getBytes(java.nio.charset.StandardCharsets.UTF_8))
                    .header("X-Razorpay-Signature", signature);
            if (eventId != null) builder.header("X-Razorpay-Event-Id", eventId);
            return mvc.perform(builder).andReturn().getResponse().getStatus();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    int webhook(String body, String eventId) {
        return webhook(body, eventId, FakeRazorpay.webhookSignature(body));
    }

    String orderStatus(long n) {
        return jdbc.queryForObject("select status from orders where order_number = ?", String.class, n);
    }

    String orderPaymentStatus(long n) {
        return jdbc.queryForObject("select payment_status from orders where order_number = ?", String.class, n);
    }

    String paymentStatus(long n) {
        return jdbc.queryForObject("select p.status from payments p join orders o on o.id = p.order_id where o.order_number = ?", String.class, n);
    }

    long count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    ApiClient manager() {
        createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        return loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
    }

    ApiClient kitchen() {
        createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
        return loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
    }

    UUID paymentId(long n) {
        return jdbc.queryForObject("select p.id from payments p join orders o on o.id = p.order_id where o.order_number = ?", UUID.class, n);
    }

    /** Places an online order and pays it through Checkout + server verification. */
    long paidOrder(ApiClient c) {
        long n = placeOnline(c);
        String order = providerOrder(n);
        var pay = FAKE.pay(order, "captured", "upi");
        assertThat(verify(c, n, order, (String) pay.get("id")).status()).isEqualTo(200);
        assertThat(orderPaymentStatus(n)).isEqualTo("PAID");
        return n;
    }

    // ================================================================== checkout

    @Nested
    class Checkout {

        @Test
        void onlineCheckoutCreatesOneRazorpayOrderForTheServerTotalAndHidesTheOrderFromTheKitchen() {
            var c = customer();
            long n = placeOnline(c);
            assertThat(paymentStatus(n)).isEqualTo("CREATED");
            assertThat(FAKE.orders.get(providerOrder(n)).get("amount")).isEqualTo(16000L);

            var s = checkout(c, n);
            assertThat(s.status()).as(s.body()).isEqualTo(200);
            assertThat(s.<String>json("$.data.keyId")).isEqualTo(FakeRazorpay.KEY_ID);
            assertThat(s.<String>json("$.data.mode")).isEqualTo("TEST");
            assertThat(((Number) s.json("$.data.amountPaise")).longValue()).isEqualTo(16000L);
            assertThat(s.<String>json("$.data.name")).isEqualTo("Caffino Grand");
            assertThat(s.body()).doesNotContain(FakeRazorpay.KEY_SECRET).doesNotContain(FakeRazorpay.WEBHOOK_SECRET);
            // A retry reuses the same Razorpay order: one order at the provider, never two charges.
            assertThat(checkout(c, n).<String>json("$.data.providerOrderId")).isEqualTo(providerOrder(n));
            assertThat(FAKE.orderCalls.get()).isEqualTo(1);

            assertThat(manager().get("/api/v1/admin/orders").body()).doesNotContain("\"orderNumber\":" + n + ",");
            var view = c.get(ORDERS + "/" + n);
            assertThat(view.<String>json("$.data.online.state")).isEqualTo("AWAITING");
            assertThat(view.<Boolean>json("$.data.online.canPay")).isTrue();
            assertThat(view.<Boolean>json("$.data.online.testMode")).isTrue();
            assertThat(view.<String>json("$.data.online.payBy")).isNotNull();
        }

        @Test
        void orderingOptionsShowOnlinePaymentInTestMode() {
            var o = client().get("/api/v1/public/ordering");
            assertThat(o.<Boolean>json("$.data.paymentMethods[0].available")).isTrue();
            assertThat(o.<String>json("$.data.paymentMethods[0].note")).contains("Test mode");
            jdbc.update("update restaurant_settings set online_payment_enabled = false");
            assertThat(client().get("/api/v1/public/ordering").<Boolean>json("$.data.paymentMethods[0].available")).isFalse();
        }

        @Test
        void providerDownRollsTheOrderBack() {
            FAKE.down = true;
            var c = customer();
            String body = "{\"lines\":[{\"menuItemId\":\"" + lassi + "\",\"addOnIds\":[],\"quantity\":1}],\"customerName\":\"Asha Rao\","
                    + "\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"ONLINE\",\"expectedTotal\":80.00}";
            var r = c.post(ORDERS, body, Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(r.status()).isEqualTo(503);
            assertThat(r.errorCode()).isEqualTo("PAYMENT_PROVIDER_UNAVAILABLE");
            assertThat(count("select count(*) from orders")).isZero();
        }

        @Test
        void anotherCustomerCannotPayOrSeeTheOrder() {
            long n = placeOnline(customer());
            var other = loggedInCustomer("9876500000");
            assertThat(checkout(other, n).status()).isEqualTo(404);
            assertThat(other.post(ORDERS + "/" + n + "/payment/verify", verifyBody("order_x", "pay_x", "ab")).status()).isEqualTo(404);
        }
    }

    // ================================================================== Checkout result

    @Nested
    class CheckoutResult {

        @Test
        void aVerifiedResultIsConfirmedWithRazorpayBeforeTheOrderIsPlaced() {
            var c = customer();
            long n = placeOnline(c);
            String order = providerOrder(n);
            var pay = FAKE.pay(order, "captured", "upi");
            var r = verify(c, n, order, (String) pay.get("id"));
            assertThat(r.status()).as(r.body()).isEqualTo(200);
            assertThat(r.<String>json("$.data.status")).isEqualTo("PLACED");
            assertThat(r.<String>json("$.data.online.state")).isEqualTo("PAID");
            assertThat(r.<String>json("$.data.online.method")).isEqualTo("upi");
            assertThat(count("select count(*) from payment_transactions where type = 'CAPTURE' and source = 'CHECKOUT_CALLBACK' and signature_verified")).isEqualTo(1);
            assertThat(auditRows("payment.captured")).hasSize(1);
            assertThat(manager().get("/api/v1/admin/orders").body()).contains("\"orderNumber\":" + n);
        }

        @Test
        void aForgedSignatureChangesNothing() {
            var c = customer();
            long n = placeOnline(c);
            String order = providerOrder(n);
            var pay = FAKE.pay(order, "captured", "upi");
            var r = c.post(ORDERS + "/" + n + "/payment/verify", verifyBody(order, (String) pay.get("id"), "0".repeat(64)));
            assertThat(r.status()).isEqualTo(400);
            assertThat(r.errorCode()).isEqualTo("SIGNATURE_INVALID");
            assertThat(orderStatus(n)).isEqualTo("PENDING_PAYMENT");
            assertThat(auditRows("payment.signature_rejected")).hasSize(1);
        }

        @Test
        void theBrowserCannotMarkAPaymentCapturedThatRazorpayHasNot() {
            var c = customer();
            long n = placeOnline(c);
            String order = providerOrder(n);
            var pay = FAKE.pay(order, "authorized", "card");   // correctly signed, but not captured at Razorpay
            assertThat(verify(c, n, order, (String) pay.get("id")).status()).isEqualTo(200);
            assertThat(orderStatus(n)).isEqualTo("PENDING_PAYMENT");
            assertThat(orderPaymentStatus(n)).isEqualTo("AUTHORIZED");
            assertThat(c.get(ORDERS + "/" + n).<String>json("$.data.online.state")).isEqualTo("PROCESSING");

            // A signature for a payment that belongs to another Razorpay order is refused.
            var stranger = FAKE.pay(order, "captured", "upi");
            stranger.put("order_id", "order_OTHER");
            assertThat(verify(c, n, order, (String) stranger.get("id")).errorCode()).isEqualTo("PAYMENT_MISMATCH");
            assertThat(orderStatus(n)).isEqualTo("PENDING_PAYMENT");

            // Auto-capture happens later; the webhook completes the order.
            FAKE.capture((String) pay.get("id"));
            assertThat(webhook(FAKE.paymentWebhook("payment.captured", (String) pay.get("id")), "evt_cap_1")).isEqualTo(200);
            assertThat(orderStatus(n)).isEqualTo("PLACED");
        }

        @Test
        void whenRazorpayCannotBeReachedTheOrderWaitsForTheWebhook() {
            var c = customer();
            long n = placeOnline(c);
            String order = providerOrder(n);
            var pay = FAKE.pay(order, "captured", "upi");
            FAKE.down = true;
            assertThat(verify(c, n, order, (String) pay.get("id")).status()).isEqualTo(200);
            assertThat(orderStatus(n)).isEqualTo("PENDING_PAYMENT");
            FAKE.down = false;
            assertThat(webhook(FAKE.paymentWebhook("payment.captured", (String) pay.get("id")), "evt_cap_2")).isEqualTo(200);
            assertThat(orderStatus(n)).isEqualTo("PLACED");
        }

        @Test
        void aFailedPaymentCanBeRetriedOnTheSameRazorpayOrder() {
            var c = customer();
            long n = placeOnline(c);
            String order = providerOrder(n);
            var failed = FAKE.pay(order, "failed", "card");
            assertThat(verify(c, n, order, (String) failed.get("id")).status()).isEqualTo(200);
            var view = c.get(ORDERS + "/" + n);
            assertThat(view.<String>json("$.data.online.state")).isEqualTo("FAILED");
            assertThat(view.<Boolean>json("$.data.online.canPay")).isTrue();
            assertThat(view.<String>json("$.data.online.failureReason")).contains("declined");

            assertThat(checkout(c, n).<String>json("$.data.providerOrderId")).isEqualTo(order);
            var ok = FAKE.pay(order, "captured", "upi");
            assertThat(verify(c, n, order, (String) ok.get("id")).<String>json("$.data.status")).isEqualTo("PLACED");
            assertThat(checkout(c, n).errorCode()).isEqualTo("NOT_AWAITING_PAYMENT");
            assertThat(FAKE.orderCalls.get()).isEqualTo(1);
        }
    }

    // ================================================================== webhooks

    @Nested
    class Webhooks {

        @Test
        void duplicateAndOverlappingEventsAreAppliedOnce() {
            long n = placeOnline(customer());
            var pay = FAKE.pay(providerOrder(n), "captured", "upi");
            String id = (String) pay.get("id");
            String body = FAKE.paymentWebhook("payment.captured", id);
            assertThat(webhook(body, "evt_1")).isEqualTo(200);
            assertThat(webhook(body, "evt_1")).isEqualTo(200);                                   // redelivery
            assertThat(webhook(FAKE.paymentWebhook("order.paid", id), "evt_2")).isEqualTo(200);  // same capture, other event
            assertThat(orderStatus(n)).isEqualTo("PLACED");
            assertThat(count("select count(*) from payment_transactions where type = 'CAPTURE'")).isEqualTo(1);
            assertThat(count("select count(*) from payment_webhook_events")).isEqualTo(2);
            assertThat(count("select count(*) from payment_webhook_events where status = 'PROCESSED'")).isEqualTo(2);
            assertThat(count("select count(*) from order_status_history h join orders o on o.id = h.order_id where o.order_number = ? and h.to_status = 'PLACED'", n)).isEqualTo(1);
        }

        @Test
        void lateAndOutOfOrderEventsNeverDowngradeACapture() {
            long n = placeOnline(customer());
            String order = providerOrder(n);
            var failed = FAKE.pay(order, "failed", "card");
            var ok = FAKE.pay(order, "captured", "upi");
            assertThat(webhook(FAKE.paymentWebhook("payment.captured", (String) ok.get("id")), "evt_a")).isEqualTo(200);
            // Delivered late: the authorisation of the captured payment and an earlier failed attempt.
            ok.put("status", "authorized");
            assertThat(webhook(FAKE.paymentWebhook("payment.authorized", (String) ok.get("id")), "evt_b")).isEqualTo(200);
            assertThat(webhook(FAKE.paymentWebhook("payment.failed", (String) failed.get("id")), "evt_c")).isEqualTo(200);
            assertThat(paymentStatus(n)).isEqualTo("CAPTURED");
            assertThat(orderPaymentStatus(n)).isEqualTo("PAID");
            assertThat(orderStatus(n)).isEqualTo("PLACED");
            assertThat(count("select count(*) from payment_transactions")).isEqualTo(3); // full trail kept
        }

        @Test
        void aFailureDoesNotOverrideAnAuthorisationStillBeingCaptured() {
            long n = placeOnline(customer());
            String order = providerOrder(n);
            var auth = FAKE.pay(order, "authorized", "card");
            var failed = FAKE.pay(order, "failed", "card");
            assertThat(webhook(FAKE.paymentWebhook("payment.authorized", (String) auth.get("id")), "evt_x1")).isEqualTo(200);
            assertThat(webhook(FAKE.paymentWebhook("payment.failed", (String) failed.get("id")), "evt_x2")).isEqualTo(200);
            assertThat(paymentStatus(n)).isEqualTo("AUTHORIZED");
            assertThat(orderPaymentStatus(n)).isEqualTo("AUTHORIZED");
        }

        @Test
        void anInvalidSignatureIsRejectedStoredSeparatelyAndCannotBlockTheRealEvent() {
            long n = placeOnline(customer());
            var pay = FAKE.pay(providerOrder(n), "captured", "upi");
            String body = FAKE.paymentWebhook("payment.captured", (String) pay.get("id"));
            assertThat(webhook(body, "evt_real", "f".repeat(64))).isEqualTo(400);
            assertThat(webhook(body, "evt_real", null)).isEqualTo(400);
            assertThat(orderStatus(n)).isEqualTo("PENDING_PAYMENT");
            assertThat(count("select count(*) from payment_webhook_events where not signature_valid and status = 'IGNORED'")).isEqualTo(1);
            assertThat(auditRows("payment.webhook_rejected")).isNotEmpty();
            // The genuine delivery with the same event id is still processed.
            assertThat(webhook(body, "evt_real")).isEqualTo(200);
            assertThat(orderStatus(n)).isEqualTo("PLACED");
        }

        @Test
        void malformedUnknownAndForeignEventsAreHandledSafely() {
            assertThat(webhook("not json", "evt_m")).isEqualTo(400);
            String other = "{\"event\":\"subscription.charged\",\"payload\":{}}";
            assertThat(webhook(other, "evt_u")).isEqualTo(200);
            String foreign = "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_X\",\"order_id\":\"order_NOT_OURS\",\"amount\":100,\"status\":\"captured\"}}}}";
            assertThat(webhook(foreign, "evt_f")).isEqualTo(200);
            assertThat(count("select count(*) from payment_webhook_events where status = 'IGNORED'")).isEqualTo(2);
        }

        @Test
        void aWrongAmountIsRecordedButNeverMarksTheOrderPaid() {
            long n = placeOnline(customer());
            var pay = FAKE.payWithAmount(providerOrder(n), "captured", "upi", 100);
            assertThat(webhook(FAKE.paymentWebhook("payment.captured", (String) pay.get("id")), "evt_w")).isEqualTo(200);
            assertThat(orderStatus(n)).isEqualTo("PENDING_PAYMENT");
            assertThat(orderPaymentStatus(n)).isEqualTo("UNPAID");
            assertThat(count("select count(*) from payment_transactions where error_code = 'AMOUNT_MISMATCH'")).isEqualTo(1);
            assertThat(auditRows("payment.amount_mismatch")).hasSize(1);
        }

        @Test
        void theCheckoutResultAndTheWebhookArrivingTogetherAreAppliedOnce() throws Exception {
            var c = customer();
            long n = placeOnline(c);
            String order = providerOrder(n);
            var pay = FAKE.pay(order, "captured", "upi");
            String id = (String) pay.get("id");
            String body = FAKE.paymentWebhook("payment.captured", id);
            CountDownLatch go = new CountDownLatch(1);
            var a = CompletableFuture.supplyAsync(() -> { await(go); return verify(c, n, order, id).status(); });
            var b = CompletableFuture.supplyAsync(() -> { await(go); return webhook(body, "evt_race"); });
            var d = CompletableFuture.supplyAsync(() -> { await(go); return webhook(body, "evt_race"); });
            go.countDown();
            assertThat(List.of(a.get(), b.get(), d.get())).containsOnly(200);
            assertThat(orderStatus(n)).isEqualTo("PLACED");
            assertThat(count("select count(*) from payment_transactions where type = 'CAPTURE'")).isEqualTo(1);
            assertThat(count("select count(*) from order_status_history h join orders o on o.id = h.order_id where o.order_number = ? and h.to_status = 'PLACED'", n)).isEqualTo(1);
        }

        private static void await(CountDownLatch l) {
            try {
                l.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
    }

    // ================================================================== unpaid orders

    @Nested
    class UnpaidOrders {

        @Test
        void anUnpaidOrderIsCancelledWhenTheWindowEnds() {
            var c = customer();
            long n = placeOnline(c);
            clock.advance(Duration.ofMinutes(14));
            assertThat(reconciliation.expirePendingOrders()).isZero();
            clock.advance(Duration.ofMinutes(2));
            assertThat(reconciliation.expirePendingOrders()).isEqualTo(1);
            assertThat(orderStatus(n)).isEqualTo("CANCELLED");
            assertThat(paymentStatus(n)).isEqualTo("CANCELLED");
            assertThat(auditRows("order.payment_expired")).hasSize(1);
            var c2 = loggedInCustomer("9876543210");
            assertThat(checkout(c2, n).errorCode()).isEqualTo("NOT_AWAITING_PAYMENT");
            assertThat(c2.get(ORDERS + "/" + n).<String>json("$.data.online.state")).isEqualTo("EXPIRED");
        }

        @Test
        void aPaymentThatWentThroughIsFoundBeforeCancelling() {
            long n = placeOnline(customer());
            FAKE.pay(providerOrder(n), "captured", "upi"); // webhook never arrived
            clock.advance(Duration.ofMinutes(16));
            assertThat(reconciliation.expirePendingOrders()).isZero();
            assertThat(orderStatus(n)).isEqualTo("PLACED");
            assertThat(orderPaymentStatus(n)).isEqualTo("PAID");
        }

        @Test
        void moneyArrivingAfterTheOrderClosedIsRefundedInFull() {
            var c = customer();
            long n = placeOnline(c);
            assertThat(c.post(ORDERS + "/" + n + "/cancel", "{}").status()).isEqualTo(200);
            assertThat(paymentStatus(n)).isEqualTo("CANCELLED");
            var pay = FAKE.pay(providerOrder(n), "captured", "upi"); // customer paid in a tab left open
            assertThat(webhook(FAKE.paymentWebhook("payment.captured", (String) pay.get("id")), "evt_late")).isEqualTo(200);
            assertThat(orderStatus(n)).isEqualTo("CANCELLED");
            assertThat(paymentStatus(n)).isEqualTo("REFUNDED");
            assertThat(orderPaymentStatus(n)).isEqualTo("REFUNDED");
            assertThat(jdbc.queryForObject("select source from refunds", String.class)).isEqualTo("LATE_PAYMENT");
            assertThat(FAKE.refunds).hasSize(1);
            assertThat(c.get(ORDERS + "/" + n).<String>json("$.data.online.refunds[0].status")).isEqualTo("PROCESSED");
        }
    }

    // ================================================================== refunds

    @Nested
    class Refunds {

        @Test
        void rejectingAPaidOnlineOrderRefundsItInFull() {
            long n = paidOrder(customer());
            var m = manager();
            assertThat(m.post("/api/v1/admin/orders/" + n + "/reject", "{\"reason\":\"Out of stock\"}").status()).isEqualTo(200);
            assertThat(paymentStatus(n)).isEqualTo("REFUNDED");
            assertThat(orderPaymentStatus(n)).isEqualTo("REFUNDED");
            assertThat(jdbc.queryForObject("select source from refunds", String.class)).isEqualTo("ORDER_REJECTED");
            assertThat(auditRows("payment.refund_requested")).hasSize(1);
            assertThat(auditRows("payment.refund_processed")).hasSize(1);
        }

        @Test
        void staffCanRefundPartiallyWithAReasonAndNeverTwice() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            var m = manager();
            String key = UUID.randomUUID().toString();
            var r = m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":50.00,\"reason\":\"One lassi was missing\"}",
                    Map.of("Idempotency-Key", key));
            assertThat(r.status()).as(r.body()).isEqualTo(200);
            assertThat(r.<String>json("$.data.payment.status")).isEqualTo("PARTIALLY_REFUNDED");
            assertThat(r.<String>json("$.data.refundable")).isEqualTo("110.00");
            // The same request again (double click / retry) does not refund twice.
            assertThat(m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":50.00,\"reason\":\"One lassi was missing\"}",
                    Map.of("Idempotency-Key", key)).status()).isEqualTo(200);
            assertThat(FAKE.refundCalls.get()).isEqualTo(1);
            assertThat(count("select count(*) from refunds")).isEqualTo(1);
            assertThat(orderPaymentStatus(n)).isEqualTo("PARTIALLY_REFUNDED");
            // More than what is left is refused.
            var tooMuch = m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":110.01,\"reason\":\"Too much\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(tooMuch.status()).isEqualTo(400);
            assertThat(tooMuch.body()).contains("110.00");
            // A reason is required; an Idempotency-Key is required.
            assertThat(m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":1.00,\"reason\":\"\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString())).status()).isEqualTo(400);
            assertThat(m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":1.00,\"reason\":\"Test\"}").errorCode())
                    .isEqualTo("IDEMPOTENCY_KEY_REQUIRED");
            var rest = m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":110.00,\"reason\":\"Order cancelled by phone\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(rest.<String>json("$.data.payment.status")).isEqualTo("REFUNDED");
            assertThat(orderPaymentStatus(n)).isEqualTo("REFUNDED");
            var audit = auditRows("payment.refund_requested");
            assertThat(audit).hasSize(2);
            assertThat(audit.get(0).get("actor_user_id")).isNotNull();
        }

        @Test
        void aLostRefundResponseIsRecoveredByReceiptWithoutRefundingTwice() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            FAKE.loseNextRefundResponse = true;
            var r = manager().post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":160.00,\"reason\":\"Customer complaint\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(r.status()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select status from refunds", String.class)).isEqualTo("PENDING");
            reconciliation.sweep();
            assertThat(jdbc.queryForObject("select status from refunds", String.class)).isEqualTo("PROCESSED");
            assertThat(FAKE.refunds).hasSize(1);
            assertThat(FAKE.refundIdempotencyKeys).hasSize(1); // found again by receipt: never sent twice
            assertThat(paymentStatus(n)).isEqualTo("REFUNDED");
        }

        @Test
        void refundWebhooksMoveAPendingRefundOnAndDashboardRefundsAreRecorded() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            FAKE.refundStatus = "pending";
            manager().post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":60.00,\"reason\":\"Late order\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(jdbc.queryForObject("select status from refunds", String.class)).isEqualTo("PENDING");
            String refundId = jdbc.queryForObject("select razorpay_refund_id from refunds", String.class);
            FAKE.refunds.get(refundId).put("status", "processed");
            assertThat(webhook(FAKE.refundWebhook("refund.processed", refundId), "evt_r1")).isEqualTo(200);
            assertThat(webhook(FAKE.refundWebhook("refund.processed", refundId), "evt_r1")).isEqualTo(200);
            assertThat(jdbc.queryForObject("select amount_refunded from payments where id = ?", BigDecimal.class, p)).isEqualByComparingTo("60.00");

            FAKE.refundStatus = "processed";
            String paymentProviderId = jdbc.queryForObject("select razorpay_payment_id from payment_transactions where type = 'CAPTURE'", String.class);
            var dash = FAKE.dashboardRefund(paymentProviderId, 4000);
            assertThat(webhook(FAKE.refundWebhook("refund.processed", (String) dash.get("id")), "evt_r2")).isEqualTo(200);
            assertThat(count("select count(*) from refunds where source = 'PROVIDER' and status = 'PROCESSED'")).isEqualTo(1);
            assertThat(jdbc.queryForObject("select amount_refunded from payments where id = ?", BigDecimal.class, p)).isEqualByComparingTo("100.00");
        }

        /**
         * Regressions (Test Mode, 2026-11-12): Razorpay refused "staff:<uuid>" as X-Refund-Idempotency, then refused a valid
         * refund carrying the header with "invalid request sent". By default the header is not sent; each refund has its
         * own receipt instead (Razorpay rejects a duplicate receipt).
         */
        @Test
        void byDefaultNoIdempotencyHeaderIsSentAndEveryRefundHasItsOwnReceipt() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            var m = manager();
            for (String amount : new String[]{"10.00", "20.00"}) {
                var r = m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":" + amount + ",\"reason\":\"Header check\"}",
                        Map.of("Idempotency-Key", UUID.randomUUID().toString()));
                assertThat(r.status()).as(r.body()).isEqualTo(200);
            }
            assertThat(FAKE.refundIdempotencyKeys).containsExactly("null", "null"); // header not sent
            assertThat(FAKE.refundReceipts).hasSize(2).doesNotHaveDuplicates().allMatch(x -> x.matches("^rf_[0-9a-f]{32}$"));
            assertThat(count("select count(*) from refunds where status = 'PROCESSED'")).isEqualTo(2);
            assertThat(jdbc.queryForObject("select amount_refunded from payments where id = ?", BigDecimal.class, p)).isEqualByComparingTo("30.00");
        }

        @Test
        void anUncertainRefundIsLookedUpBeforeItIsSentAgainAndCreatedOnce() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            FAKE.serverErrorOnNextRefund = true; // Razorpay answers 500: outcome unknown (here: nothing was created)
            var r = manager().post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":40.00,\"reason\":\"Retry check\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(r.status()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select status from refunds", String.class)).isEqualTo("PENDING"); // not failed, not resent
            assertThat(FAKE.refundCalls.get()).isEqualTo(1);
            FAKE.down = true;
            reconciliation.sweep(); // Razorpay unreachable: cannot check first, so nothing is sent
            assertThat(FAKE.refundCalls.get()).isEqualTo(1);
            FAKE.down = false;
            reconciliation.sweep(); // checks by receipt (not found), then sends once with the same receipt
            assertThat(jdbc.queryForObject("select status from refunds", String.class)).isEqualTo("PROCESSED");
            assertThat(FAKE.refundReceipts).hasSize(2);
            assertThat(FAKE.refundReceipts.get(0)).isEqualTo(FAKE.refundReceipts.get(1));
            assertThat(FAKE.refunds).hasSize(1);
            assertThat(paymentStatus(n)).isEqualTo("PARTIALLY_REFUNDED");
        }

        @Test
        void aDuplicateReceiptAnswerAdoptsTheExistingRefundInsteadOfFailingIt() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            FAKE.loseNextRefundResponse = true; // created at Razorpay, but the reply is lost
            manager().post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":25.00,\"reason\":\"Duplicate receipt check\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(jdbc.queryForObject("select status from refunds", String.class)).isEqualTo("PENDING");
            FAKE.hideRefundsInNextList = true; // Razorpay's list does not show it yet, so the retry is sent…
            reconciliation.sweep();             // …Razorpay answers "Duplicate receipt found" and the existing refund is adopted
            assertThat(jdbc.queryForObject("select status from refunds", String.class)).isEqualTo("PROCESSED");
            assertThat(FAKE.refunds).hasSize(1);
            assertThat(jdbc.queryForObject("select razorpay_refund_id from refunds", String.class))
                    .isEqualTo(FAKE.refunds.keySet().iterator().next());
            assertThat(jdbc.queryForObject("select amount_refunded from payments where id = ?", BigDecimal.class, p)).isEqualByComparingTo("25.00");
        }

        @Test
        void concurrentRefundRequestsCannotRefundTwiceOrTooMuch() throws Exception {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            var m = manager();
            // Same request twice at the same moment (double click): one refund.
            String key = UUID.randomUUID().toString();
            var a = CompletableFuture.supplyAsync(() -> m.post("/api/v1/admin/payments/" + p + "/refunds",
                    "{\"amount\":50.00,\"reason\":\"Concurrent same key\"}", Map.of("Idempotency-Key", key)).status());
            var b = CompletableFuture.supplyAsync(() -> m.post("/api/v1/admin/payments/" + p + "/refunds",
                    "{\"amount\":50.00,\"reason\":\"Concurrent same key\"}", Map.of("Idempotency-Key", key)).status());
            assertThat(List.of(a.get(), b.get())).containsOnly(200); // the second gets the first one's result
            assertThat(count("select count(*) from refunds")).isEqualTo(1);
            assertThat(FAKE.refunds).hasSize(1);
            // Two different refunds racing for the ₹110 left: they cannot both succeed (payment row lock + database limit).
            var c = CompletableFuture.supplyAsync(() -> m.post("/api/v1/admin/payments/" + p + "/refunds",
                    "{\"amount\":100.00,\"reason\":\"Race one\"}", Map.of("Idempotency-Key", UUID.randomUUID().toString())).status());
            var d = CompletableFuture.supplyAsync(() -> m.post("/api/v1/admin/payments/" + p + "/refunds",
                    "{\"amount\":100.00,\"reason\":\"Race two\"}", Map.of("Idempotency-Key", UUID.randomUUID().toString())).status());
            assertThat(List.of(c.get(), d.get())).containsExactlyInAnyOrder(200, 400);
            assertThat(count("select count(*) from refunds")).isEqualTo(2);
            assertThat(jdbc.queryForObject("select amount_refunded from payments where id = ?", BigDecimal.class, p)).isEqualByComparingTo("150.00");
            assertThat(FAKE.refunds).hasSize(2);
        }
        @Test
        void aRejectedRefundFailsCleanlyRepeatsOfItAreNotResentAndANewRequestStillWorks() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            var m = manager();
            String key = UUID.randomUUID().toString();
            FAKE.rejectNextRefund = true;
            var first = m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":80.00,\"reason\":\"Rejected check\"}",
                    Map.of("Idempotency-Key", key));
            assertThat(first.status()).isEqualTo(200);
            assertThat(first.<String>json("$.data.refunds[0].status")).isEqualTo("FAILED");
            assertThat(first.<String>json("$.data.refunds[0].failureReason")).isEqualTo("invalid request sent");
            // Razorpay's sanitised error detail is stored on the failed refund and shown to staff; its metadata is not.
            assertThat(first.<String>json("$.data.refunds[0].providerError.code")).isEqualTo("BAD_REQUEST_ERROR");
            assertThat(first.<String>json("$.data.refunds[0].providerError.source")).isEqualTo("business");
            assertThat(first.<String>json("$.data.refunds[0].providerError.step")).isEqualTo("payment_initiation");
            assertThat(first.<String>json("$.data.refunds[0].providerError.reason")).isEqualTo("input_validation_failed");
            assertThat(first.<String>json("$.data.refunds[0].providerError.field")).isEqualTo("amount");
            assertThat(first.<Integer>json("$.data.refunds[0].providerError.httpStatus")).isEqualTo(400);
            String stored = jdbc.queryForObject("select provider_error::text from refunds", String.class);
            String providerPaymentId = jdbc.queryForObject("select razorpay_payment_id from payment_transactions where type = 'CAPTURE'", String.class);
            assertThat(stored).doesNotContain("metadata").doesNotContain("order_FAKEMETA").doesNotContain(providerPaymentId)
                    .doesNotContain(FakeRazorpay.KEY_SECRET).doesNotContain("9876543210").doesNotContain("Asha");
            assertThat(auditRows("payment.refund_failed").get(0).get("after_state").toString()).contains("reason=input_validation_failed");
            assertThat(jdbc.queryForObject("select amount_refunded from payments where id = ?", BigDecimal.class, p)).isEqualByComparingTo("0.00");
            assertThat(count("select count(*) from payment_webhook_events where event_type like 'refund.%'")).isZero();
            assertThat(paymentStatus(n)).isEqualTo("CAPTURED");
            assertThat(first.<String>json("$.data.refundable")).isEqualTo("160.00"); // a failed refund holds nothing back
            // The same request again (double click / browser retry) is not sent to Razorpay a second time.
            m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":80.00,\"reason\":\"Rejected check\"}", Map.of("Idempotency-Key", key));
            assertThat(FAKE.refundCalls.get()).isEqualTo(1);
            assertThat(count("select count(*) from refunds")).isEqualTo(1);
            // A new refund request (new dialog = new key) works.
            var second = m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":30.00,\"reason\":\"Partial after failure\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(second.<String>json("$.data.payment.status")).isEqualTo("PARTIALLY_REFUNDED");
            assertThat(FAKE.refunds).hasSize(1);
            assertThat(auditRows("payment.refund_failed")).hasSize(1);
        }

        @Test
        void counterPaymentsAreNotRefundedOnline() {
            var c = customer();
            String body = "{\"lines\":[{\"menuItemId\":\"" + lassi + "\",\"addOnIds\":[],\"quantity\":1}],\"customerName\":\"Asha Rao\","
                    + "\"fulfilmentType\":\"SELF_PICKUP\",\"paymentMethod\":\"PAY_AT_PICKUP\",\"expectedTotal\":80.00}";
            long n = ((Number) c.post(ORDERS, body, Map.of("Idempotency-Key", UUID.randomUUID().toString())).json("$.data.orderNumber")).longValue();
            var m = manager();
            m.post("/api/v1/admin/orders/" + n + "/accept", null);
            assertThat(m.post("/api/v1/admin/orders/" + n + "/payments/counter", "{\"amount\":80.00,\"method\":\"CASH\"}").status()).isEqualTo(200);
            UUID p = paymentId(n);
            assertThat(m.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":10.00,\"reason\":\"Test\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString())).errorCode()).isEqualTo("COUNTER_PAYMENT");
            assertThat(m.get("/api/v1/admin/payments/" + p).<List<String>>json("$.data.allowedActions")).doesNotContain("REFUND", "RECHECK");
        }
    }

    // ================================================================== admin, permissions, reconciliation

    @Nested
    class AdminAndReconciliation {

        @Test
        void ownersAndManagersSeePaymentsKitchenStaffCannot() {
            long n = paidOrder(customer());
            UUID p = paymentId(n);
            var m = manager();
            var list = m.get("/api/v1/admin/payments?purpose=ORDER&method=ONLINE");
            assertThat(list.status()).as(list.body()).isEqualTo(200);
            assertThat(list.<Integer>json("$.data.total")).isEqualTo(1);
            assertThat(list.<String>json("$.data.payments[0].reference")).isEqualTo("Order #" + n);
            var detail = m.get("/api/v1/admin/payments/" + p);
            assertThat(detail.<List<String>>json("$.data.allowedActions")).contains("RECHECK", "REFUND");
            assertThat(detail.<String>json("$.data.transactions[0].type")).isEqualTo("CAPTURE");
            assertThat(detail.body()).doesNotContain(FakeRazorpay.KEY_SECRET);

            var k = kitchen();
            assertThat(k.get("/api/v1/admin/payments").status()).isEqualTo(403);
            assertThat(k.get("/api/v1/admin/payments/" + p).status()).isEqualTo(403);
            assertThat(k.post("/api/v1/admin/payments/" + p + "/refunds", "{\"amount\":1.00,\"reason\":\"Test\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString())).status()).isEqualTo(403);
            assertThat(k.post("/api/v1/admin/payments/reconciliation/run", null).status()).isEqualTo(403);
            assertThat(loggedInCustomer("9876500009").get("/api/v1/admin/payments").status()).isEqualTo(403);
        }

        @Test
        void aMissedWebhookIsCaughtByReconciliationAndTheDailySummaryListsProblems() {
            long n = placeOnline(customer());
            FAKE.pay(providerOrder(n), "captured", "upi");     // webhook lost
            long n2 = placeOnline(loggedInCustomer("9876500001"));
            FAKE.pay(providerOrder(n2), "authorized", "card"); // auto-capture not working

            clock.advance(Duration.ofMinutes(40));
            var report = reconciliation.runReport(PaymentReconciliationReport.Trigger.SCHEDULED, null);
            assertThat(orderStatus(n)).isEqualTo("PLACED");
            assertThat(report.getCorrectedCount()).isGreaterThanOrEqualTo(2);
            assertThat(report.isProviderReachable()).isTrue();

            var overview = manager().get("/api/v1/admin/payments/reconciliation");
            assertThat(overview.status()).as(overview.body()).isEqualTo(200);
            assertThat(overview.<Integer>json("$.data.latest.capturedCount")).isEqualTo(1);
            // The order still pending after 40 minutes was authorised: it is reported, not cancelled.
            assertThat(overview.body()).contains("AUTHORIZED_NOT_CAPTURED");
            assertThat(orderStatus(n2)).isEqualTo("PENDING_PAYMENT");
        }

        @Test
        void staffCanRunReconciliationAndRecheckAPaymentByHand() {
            long n = placeOnline(customer());
            FAKE.pay(providerOrder(n), "captured", "upi");
            var m = manager();
            var r = m.post("/api/v1/admin/payments/" + paymentId(n) + "/recheck", null);
            assertThat(r.status()).as(r.body()).isEqualTo(200);
            assertThat(r.<String>json("$.data.payment.status")).isEqualTo("CAPTURED");
            assertThat(auditRows("payment.rechecked")).hasSize(1);
            var run = m.post("/api/v1/admin/payments/reconciliation/run", null);
            assertThat(run.status()).as(run.body()).isEqualTo(200);
            assertThat(run.<String>json("$.data.trigger")).isEqualTo("MANUAL");
            assertThat(run.<String>json("$.data.runBy")).isNotNull();
            assertThat(auditRows("payment.reconciliation_run")).hasSize(1);

            FAKE.down = true;
            assertThat(m.post("/api/v1/admin/payments/" + paymentId(n) + "/recheck", null).errorCode()).isEqualTo("PROVIDER_UNREACHABLE");
        }

        @Test
        void webhookEndpointNeedsNoSessionOrCsrfButSecretsNeverAppearInStoredData() {
            long n = placeOnline(customer());
            var pay = FAKE.pay(providerOrder(n), "captured", "upi");
            assertThat(webhook(FAKE.paymentWebhook("payment.captured", (String) pay.get("id")), "evt_s")).isEqualTo(200);
            String stored = jdbc.queryForObject("select string_agg(payload::text, '') from payment_webhook_events", String.class);
            assertThat(stored).doesNotContain(FakeRazorpay.KEY_SECRET).doesNotContain(FakeRazorpay.WEBHOOK_SECRET);
            String audits = jdbc.queryForObject("select coalesce(string_agg(after_state::text, ''), '') from audit_logs", String.class);
            assertThat(audits).doesNotContain(FakeRazorpay.KEY_SECRET).doesNotContain(FakeRazorpay.WEBHOOK_SECRET);
            var hooks = manager().get("/api/v1/admin/payments/webhooks");
            assertThat(hooks.body()).doesNotContain("payload");
        }
    }

    // ================================================================== party hall

    @Nested
    class PartyHall {

        static final String MINE = "/api/v1/customers/me/party-hall/enquiries";
        static final String ADMIN = "/api/v1/admin/party-hall";

        long quotedEnquiry(ApiClient c, ApiClient m) {
            jdbc.update("update party_halls set min_guests = 20, max_guests = 100");
            for (int d = 1; d <= 7; d++) {
                jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('PARTY_HALL', ?, '19:00', '23:00')", d);
            }
            jdbc.update("update restaurant_settings set hall_hold_hours = 48, hall_advance_type = 'PERCENT', hall_advance_value = 25");
            Instant start = LocalDate.now(IST).plusDays(10).atTime(LocalTime.of(19, 0)).atZone(IST).toInstant();
            var r = c.post(MINE, "{\"eventType\":\"BIRTHDAY\",\"startsAt\":\"" + start + "\",\"guestCount\":40,\"contactName\":\"Asha Rao\"}");
            assertThat(r.status()).as(r.body()).isEqualTo(201);
            long n = ((Number) r.json("$.data.enquiryNumber")).longValue();
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/quote",
                    "{\"quotedAmount\":40000,\"advanceRequiredAmount\":10000,\"note\":\"Includes decor\"}").status()).isEqualTo(200);
            return n;
        }

        ApiClient.Response payHall(ApiClient c, long n, String kind) {
            var s = c.post(MINE + "/" + n + "/payment/checkout", "{\"kind\":\"" + kind + "\"}");
            assertThat(s.status()).as(s.body()).isEqualTo(200);
            String order = s.json("$.data.providerOrderId");
            var pay = FAKE.pay(order, "captured", "netbanking");
            String id = (String) pay.get("id");
            return c.post(MINE + "/" + n + "/payment/verify", verifyBody(order, id, FakeRazorpay.checkoutSignature(order, id)));
        }

        String hallStatus(long n) {
            return jdbc.queryForObject("select status from party_hall_bookings where enquiry_number = ?", String.class, n);
        }

        @Test
        void advanceOnlineIsRecordedButStaffStillConfirmThenTheBalanceCanBePaid() {
            var c = customer();
            var m = manager();
            long n = quotedEnquiry(c, m);
            var view = c.get(MINE + "/" + n);
            assertThat(view.<String>json("$.data.online.kind")).isEqualTo("ADVANCE");
            assertThat(view.<String>json("$.data.online.amountDue")).isEqualTo("10000.00");
            assertThat(c.post(MINE + "/" + n + "/payment/checkout", "{\"kind\":\"BALANCE\"}").errorCode()).isEqualTo("NOTHING_TO_PAY");

            var paid = payHall(c, n, "ADVANCE");
            assertThat(paid.status()).as(paid.body()).isEqualTo(200);
            assertThat(paid.<String>json("$.data.quotation.advancePaid")).isEqualTo("10000.00");
            assertThat(paid.<String>json("$.data.payments[0].method")).isEqualTo("RAZORPAY");
            assertThat(hallStatus(n)).isEqualTo("QUOTED"); // never auto-confirmed
            assertThat(paid.<Object>json("$.data.online")).isNull();

            assertThat(m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}").status()).isEqualTo(200);
            var after = c.get(MINE + "/" + n);
            assertThat(after.<String>json("$.data.online.kind")).isEqualTo("BALANCE");
            assertThat(after.<String>json("$.data.online.amountDue")).isEqualTo("30000.00");
            var balance = payHall(c, n, "BALANCE");
            assertThat(balance.<String>json("$.data.quotation.advancePaid")).isEqualTo("40000.00");
            assertThat(count("select count(*) from booking_payments where kind = 'BALANCE' and method = 'RAZORPAY'")).isEqualTo(1);
            assertThat(count("select count(*) from payments where purpose = 'PARTY_HALL_BALANCE' and status = 'CAPTURED'")).isEqualTo(1);
            assertThat(hallStatus(n)).isEqualTo("CONFIRMED");
        }

        @Test
        void hallRefundsAreStaffOnlyAndCannotLeaveAConfirmedBookingShortOfItsAdvance() {
            var c = customer();
            var m = manager();
            long n = quotedEnquiry(c, m);
            payHall(c, n, "ADVANCE");
            m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}");
            UUID advance = jdbc.queryForObject("select id from payments where purpose = 'PARTY_HALL_ADVANCE'", UUID.class);
            var refused = m.post("/api/v1/admin/payments/" + advance + "/refunds", "{\"amount\":1.00,\"reason\":\"Goodwill\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(refused.errorCode()).isEqualTo("REFUND_WOULD_UNDERPAY");
            assertThat(FAKE.refundCalls.get()).isZero();

            payHall(c, n, "BALANCE");
            UUID balance = jdbc.queryForObject("select id from payments where purpose = 'PARTY_HALL_BALANCE'", UUID.class);
            var partial = m.post("/api/v1/admin/payments/" + balance + "/refunds", "{\"amount\":5000.00,\"reason\":\"Fewer guests\"}",
                    Map.of("Idempotency-Key", UUID.randomUUID().toString()));
            assertThat(partial.status()).as(partial.body()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select advance_paid_amount from party_hall_bookings where enquiry_number = ?", BigDecimal.class, n))
                    .isEqualByComparingTo("35000.00");
            assertThat(jdbc.queryForObject("select refunded_amount from booking_payments where kind = 'BALANCE'", BigDecimal.class))
                    .isEqualByComparingTo("5000.00");
            // Online payments are refunded, never voided.
            UUID bp = jdbc.queryForObject("select id from booking_payments where kind = 'BALANCE'", UUID.class);
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/payments/" + bp + "/void", "{\"reason\":\"Test\"}").errorCode()).isEqualTo("ONLINE_PAYMENT");
        }

        @Test
        void cancellingABookingNeverRefundsAutomatically() {
            var c = customer();
            var m = manager();
            long n = quotedEnquiry(c, m);
            payHall(c, n, "ADVANCE");
            m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}");
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/cancel", "{\"reason\":\"Customer called\"}").status()).isEqualTo(200);
            reconciliation.sweep();
            assertThat(count("select count(*) from refunds")).isZero();
            assertThat(FAKE.refundCalls.get()).isZero();
            var report = reconciliation.runReport(PaymentReconciliationReport.Trigger.SCHEDULED, null);
            assertThat(report.getIssues()).contains("HALL_PAID_WHILE_CLOSED");
        }

        @Test
        void staleCheckoutIsClosedWhenTheAmountDueChanges() {
            var c = customer();
            var m = manager();
            long n = quotedEnquiry(c, m);
            var first = c.post(MINE + "/" + n + "/payment/checkout", "{\"kind\":\"ADVANCE\"}");
            String a = first.json("$.data.providerOrderId");
            assertThat(first.<String>json("$.data.expiresAt")).isNotNull(); // Checkout closes after 10 minutes
            // A second Pay gets a fresh order for the amount due now; the first one is closed.
            String b = c.post(MINE + "/" + n + "/payment/checkout", "{\"kind\":\"ADVANCE\"}").json("$.data.providerOrderId");
            assertThat(b).isNotEqualTo(a);
            assertThat(jdbc.queryForObject("select status from payments where razorpay_order_id = ?", String.class, a)).isEqualTo("CANCELLED");
            // Staff see that a customer may be paying online right now.
            var panel = m.get(ADMIN + "/enquiries/" + n);
            assertThat(panel.<String>json("$.data.onlineInProgress.amount")).isEqualTo("10000.00");
            assertThat(panel.<String>json("$.data.onlineInProgress.status")).isEqualTo("CREATED");
            // Staff record ₹4,000 cash: the open online order for ₹10,000 is closed at once…
            var recorded = m.post(ADMIN + "/enquiries/" + n + "/payments", "{\"kind\":\"ADVANCE\",\"method\":\"CASH\",\"amount\":4000}");
            assertThat(recorded.status()).as(recorded.body()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select status from payments where razorpay_order_id = ?", String.class, b)).isEqualTo("CANCELLED");
            assertThat((Object) recorded.json("$.data.onlineInProgress")).isNull();
            assertThat(auditRows("party_hall.payment_recorded").get(0).get("after_state").toString()).contains("closedOnlineAttempts");
            // …the customer's page now shows ₹6,000, and a new Pay charges ₹6,000.
            assertThat(c.get(MINE + "/" + n).<String>json("$.data.online.amountDue")).isEqualTo("6000.00");
            var third = c.post(MINE + "/" + n + "/payment/checkout", "{\"kind\":\"ADVANCE\"}");
            assertThat(((Number) third.json("$.data.amountPaise")).longValue()).isEqualTo(600000L);
            assertThat(count("select count(*) from payments where status in ('CREATED', 'FAILED')")).isEqualTo(1);

            // Safeguard kept: if the closed ₹10,000 order is still paid (screen left open), the money is recorded,
            // nothing is confirmed automatically and the overpayment is flagged for staff.
            FAKE.pay(b, "captured", "upi");
            String payId = FAKE.payments.values().stream().filter(p -> b.equals(p.get("order_id"))).map(p -> (String) p.get("id")).findFirst().orElseThrow();
            assertThat(webhook(FAKE.paymentWebhook("payment.captured", payId), "evt_stale")).isEqualTo(200);
            assertThat(jdbc.queryForObject("select advance_paid_amount from party_hall_bookings where enquiry_number = ?", BigDecimal.class, n))
                    .isEqualByComparingTo("14000.00");
            assertThat(auditRows("payment.stale_checkout_paid")).hasSize(1);
            assertThat(c.get(MINE + "/" + n).<Object>json("$.data.online")).isNull(); // nothing more is offered
            var report = reconciliation.runReport(PaymentReconciliationReport.Trigger.SCHEDULED, null);
            assertThat(report.getIssues()).contains("HALL_STALE_CHECKOUT").doesNotContain("HALL_OVERPAID");
        }
    }
}
