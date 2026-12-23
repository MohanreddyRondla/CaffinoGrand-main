package in.caffinogrand.api.database;

import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentStatus;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.payments.domain.*;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.repository.PaymentWebhookEventRepository;
import in.caffinogrand.api.support.DatabaseIntegrationTest;
import in.caffinogrand.api.users.domain.User;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Test 7 and payment integrity: uniqueness, duplicate protection, refunds and webhook idempotency. */
class PaymentIntegrityTest extends DatabaseIntegrationTest {

    private static final String SHA = "a".repeat(64);

    @Autowired
    OrderRepository orders;
    @Autowired
    PaymentRepository payments;
    @Autowired
    PaymentWebhookEventRepository webhooks;

    private UUID order() {
        return inTx(() -> newOrder(newCustomer("+91900000" + (1000 + (int) (Math.random() * 8999))),
                newMenuItem("dish-" + UUID.randomUUID().toString().substring(0, 8), "500.00"), 1).getId());
    }

    private UUID razorpayPayment(UUID orderId, PaymentStatus status, String razorpayOrderId) {
        return inTx(() -> {
            Order order = orders.getReferenceById(orderId);
            Payment p = Payment.forOrder(order, PaymentMethod.RAZORPAY, new BigDecimal("500.00"), UUID.randomUUID().toString());
            p.setRazorpayOrderId(razorpayOrderId);
            p.setStatus(status);
            if (PaymentStatus.CAPTURED_STATES.contains(status)) p.setCapturedAt(Instant.now());
            em.persist(p);
            return p.getId();
        });
    }

    @Test
    void razorpayOrderIdsAndIdempotencyKeysAreUnique() {
        UUID orderId = order();
        razorpayPayment(orderId, PaymentStatus.FAILED, "order_A");
        assertViolates("ux_payments_razorpay_order", () -> razorpayPayment(orderId, PaymentStatus.CREATED, "order_A"));
    }

    @Test
    void oneRazorpayOrderPerFoodOrderAndOnlyOneSuccessfulPayment() {
        // V13: retries reuse the order's single Razorpay order, so a second online attempt is refused.
        UUID orderId = order();
        razorpayPayment(orderId, PaymentStatus.FAILED, "order_1");
        assertViolates("ux_payments_one_online_per_order", () -> razorpayPayment(orderId, PaymentStatus.CREATED, "order_2"));

        // V7: never two successful payments for one order (here an online capture and a counter payment).
        UUID other = order();
        razorpayPayment(other, PaymentStatus.CAPTURED, "order_3");
        UUID staffId = inTx(() -> {
            User u = User.staff("cashier-" + UUID.randomUUID() + "@caffino.test");
            em.persist(u);
            return u.getId();
        });
        assertViolates("ux_payments_one_success_per_order", () -> inTx(() -> {
            Payment p = Payment.forOrder(orders.getReferenceById(other), PaymentMethod.CASH, new BigDecimal("500.00"), UUID.randomUUID().toString());
            p.setStatus(PaymentStatus.CAPTURED);
            p.setCapturedAt(Instant.now());
            p.setCollectedAt(Instant.now());
            p.setCollectedBy(em.getReference(User.class, staffId));
            em.persist(p);
        }));
        assertThat(payments.findByOrderIdOrderByCreatedAtAsc(other)).hasSize(1);
    }

    @Test
    void refundStateMatchesTheRefundedAmount() {
        UUID paymentId = razorpayPayment(order(), PaymentStatus.CAPTURED, "order_S");
        assertViolates("ck_pay_refund_state", () -> inTx(() -> payments.findById(paymentId).orElseThrow().setStatus(PaymentStatus.REFUNDED)));
        assertViolates("ck_pay_refund_state", () -> inTx(() -> payments.findById(paymentId).orElseThrow().setAmountRefunded(new BigDecimal("1.00"))));
        inTx(() -> {
            Payment p = payments.findById(paymentId).orElseThrow();
            p.setAmountRefunded(new BigDecimal("500.00"));
            p.setStatus(PaymentStatus.REFUNDED);
        });
        // V15: provider error detail is only kept on FAILED refunds.
        assertViolates("ck_refunds_provider_error", () -> inTx(() -> {
            Refund r = new Refund(payments.getReferenceById(paymentId), new BigDecimal("1.00"), "pending with detail", "rf-pe", RefundSource.LATE_PAYMENT);
            r.setProviderError("{\"code\":\"BAD_REQUEST_ERROR\"}");
            em.persist(r);
        }));
    }

    @Test
    void theSameRazorpayEventIsRecordedOnceAndCallbacksNeedAVerifiedSignature() {
        UUID paymentId = razorpayPayment(order(), PaymentStatus.CREATED, "order_X");
        inTx(() -> payments.findById(paymentId).orElseThrow().record(transaction("pay_1", PaymentEventSource.WEBHOOK, true)));
        assertViolates("ux_pt_razorpay_payment_type", () -> inTx(() ->
                payments.findById(paymentId).orElseThrow().record(transaction("pay_1", PaymentEventSource.RECONCILIATION, true))));
        assertViolates("ck_pt_callback_verified", () -> inTx(() ->
                payments.findById(paymentId).orElseThrow().record(transaction("pay_2", PaymentEventSource.CHECKOUT_CALLBACK, false))));
    }

    private static PaymentTransaction transaction(String razorpayPaymentId, PaymentEventSource source, boolean verified) {
        PaymentTransaction t = new PaymentTransaction();
        t.setType(PaymentTransactionType.CAPTURE);
        t.setStatus(PaymentTransactionStatus.SUCCESS);
        t.setAmount(new BigDecimal("500.00"));
        t.setRazorpayPaymentId(razorpayPaymentId);
        t.setProviderMethod("upi");
        t.setSource(source);
        t.setSignatureVerified(verified);
        t.setRawPayload("{\"id\":\"" + razorpayPaymentId + "\",\"method\":\"upi\"}");
        t.setOccurredAt(Instant.now());
        return t;
    }

    @Test
    void anOrderCannotBeMarkedPaidWithoutACapturedPayment() {
        UUID orderId = order();
        // Frontend-style "success" with no verified payment: rejected at commit by the deferred trigger.
        assertViolates("ck_orders_paid_requires_payment", () -> inTx(() ->
                orders.findById(orderId).orElseThrow().setPaymentStatus(OrderPaymentStatus.PAID)));
        razorpayPayment(orderId, PaymentStatus.AUTHORIZED, "order_P");
        assertViolates("ck_orders_paid_requires_payment", () -> inTx(() ->
                orders.findById(orderId).orElseThrow().setPaymentStatus(OrderPaymentStatus.PAID)));

        // Capture and mark paid in one transaction, in either order (the check runs at commit).
        inTx(() -> {
            orders.findById(orderId).orElseThrow().setPaymentStatus(OrderPaymentStatus.PAID);
            Payment p = payments.findByOrderIdOrderByCreatedAtAsc(orderId).getFirst();
            p.setStatus(PaymentStatus.CAPTURED);
            p.setCapturedAt(Instant.now());
        });
        assertThat(orders.findById(orderId).orElseThrow().getPaymentStatus()).isEqualTo(OrderPaymentStatus.PAID);
    }

    @Test
    void cashCollectedAtPickupMustRecordTheStaffMember() {
        UUID orderId = order();
        UUID staffId = inTx(() -> newStaffUser("counter@example.test").getId());
        assertViolates("ck_pay_counter_collection", () -> inTx(() -> {
            Payment p = Payment.forOrder(orders.getReferenceById(orderId), PaymentMethod.CASH,
                    new BigDecimal("500.00"), UUID.randomUUID().toString());
            p.setStatus(PaymentStatus.CAPTURED);
            p.setCapturedAt(Instant.now());
            em.persist(p);
        }));
        inTx(() -> {
            Payment p = Payment.forOrder(orders.getReferenceById(orderId), PaymentMethod.CASH,
                    new BigDecimal("500.00"), UUID.randomUUID().toString());
            p.setStatus(PaymentStatus.CAPTURED);
            p.setCapturedAt(Instant.now());
            p.setCollectedAt(Instant.now());
            p.setCollectedBy(em.getReference(User.class, staffId));
            em.persist(p);
        });
        assertViolates("ck_pay_razorpay_ref", () -> razorpayPayment(order(), PaymentStatus.CREATED, null));
    }

    @Test
    void refundsCannotExceedThePaymentAndAreIdempotent() {
        UUID paymentId = razorpayPayment(order(), PaymentStatus.CAPTURED, "order_R");
        inTx(() -> em.persist(new Refund(payments.getReferenceById(paymentId), new BigDecimal("300.00"), "item missing", "rf-1", RefundSource.LATE_PAYMENT)));
        assertViolates("ck_refunds_total", () -> inTx(() ->
                em.persist(new Refund(payments.getReferenceById(paymentId), new BigDecimal("200.01"), "too much", "rf-2", RefundSource.LATE_PAYMENT))));
        inTx(() -> em.persist(new Refund(payments.getReferenceById(paymentId), new BigDecimal("200.00"), "rest", "rf-3", RefundSource.LATE_PAYMENT)));
        assertViolates("ux_refunds_idempotency", () -> inTx(() ->
                em.persist(new Refund(payments.getReferenceById(paymentId), new BigDecimal("1.00"), "retry", "rf-1", RefundSource.LATE_PAYMENT))));
        assertThat(jdbc.queryForObject("select sum(amount) from refunds", BigDecimal.class)).isEqualByComparingTo("500.00");
    }

    @Test
    void duplicateWebhookDeliveriesAreStoredOnce() {
        int first = inTx(() -> webhooks.insertIfAbsent("RAZORPAY", "evt_1", "payment.captured", true, "{\"a\":1}", SHA, "RECEIVED", null, java.time.Instant.now()));
        int again = inTx(() -> webhooks.insertIfAbsent("RAZORPAY", "evt_1", "payment.captured", true, "{\"a\":1}", SHA, "RECEIVED", null, java.time.Instant.now()));
        assertThat(first).isEqualTo(1);
        assertThat(again).isZero();

        PaymentWebhookEvent stored = webhooks.findByProviderAndEventId(PaymentProvider.RAZORPAY, "evt_1").orElseThrow();
        assertThat(stored.getPayload()).contains("\"a\"");
        assertThat(stored.getStatus()).isEqualTo(WebhookEventStatus.RECEIVED);

        assertViolates("ux_pwe_provider_event", () -> inTx(() -> {
            PaymentWebhookEvent dup = new PaymentWebhookEvent();
            dup.setProvider(PaymentProvider.RAZORPAY);
            dup.setEventId("evt_1");
            dup.setEventType("payment.captured");
            dup.setSignatureValid(true);
            dup.setPayload("{}");
            dup.setPayloadSha256(SHA);
            em.persist(dup);
        }));
    }

    @Test
    void webhooksWithAnInvalidSignatureCanNeverBeProcessed() {
        inTx(() -> webhooks.insertIfAbsent("RAZORPAY", "evt_bad", "payment.captured", false, "{}", SHA, "IGNORED", "Invalid signature", java.time.Instant.now()));
        assertViolates("ck_pwe_invalid_not_processed", () -> inTx(() -> {
            PaymentWebhookEvent e = webhooks.findByProviderAndEventId(PaymentProvider.RAZORPAY, "evt_bad").orElseThrow();
            e.setStatus(WebhookEventStatus.PROCESSED);
        }));
    }
}
