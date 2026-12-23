package in.caffinogrand.api.payments;

import in.caffinogrand.api.payments.razorpay.PaymentGatewayConfigAccess;
import in.caffinogrand.api.payments.razorpay.RazorpayProperties;
import in.caffinogrand.api.payments.razorpay.RazorpaySignatures;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Signature checks (known vectors) and the start-up guards that keep live payments off. No Spring. */
class RazorpaySafetyTest {

    @Test
    void hmacMatchesAKnownVector() {
        // RFC 4231 test case 2 (key "Jefe").
        assertThat(RazorpaySignatures.hmacHex("Jefe", "what do ya want for nothing?".getBytes(StandardCharsets.UTF_8)))
                .isEqualTo("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    }

    @Test
    void checkoutSignatureIsOrderPipePayment() {
        String sig = RazorpaySignatures.hmacHex("secret", "order_1|pay_1".getBytes(StandardCharsets.UTF_8));
        assertThat(RazorpaySignatures.checkoutValid("secret", "order_1", "pay_1", sig)).isTrue();
        assertThat(RazorpaySignatures.checkoutValid("secret", "order_1", "pay_1", sig.toUpperCase())).isTrue();
        assertThat(RazorpaySignatures.checkoutValid("secret", "order_1", "pay_2", sig)).isFalse();
        assertThat(RazorpaySignatures.checkoutValid("other", "order_1", "pay_1", sig)).isFalse();
        assertThat(RazorpaySignatures.checkoutValid("secret", "order_1", "pay_1", null)).isFalse();
        assertThat(RazorpaySignatures.checkoutValid("secret", "order_1", "pay_1", "short")).isFalse();
    }

    @Test
    void webhookSignatureCoversTheExactBytes() {
        byte[] body = "{\"event\":\"payment.captured\"}".getBytes(StandardCharsets.UTF_8);
        String sig = RazorpaySignatures.hmacHex("whsec-0123456789abcdef", body);
        assertThat(RazorpaySignatures.webhookValid("whsec-0123456789abcdef", body, sig)).isTrue();
        byte[] spaced = "{\"event\": \"payment.captured\"}".getBytes(StandardCharsets.UTF_8);
        assertThat(RazorpaySignatures.webhookValid("whsec-0123456789abcdef", spaced, sig)).isFalse();
    }

    private static RazorpayProperties props(String key, String base, boolean liveApproved) {
        return props(key, base, liveApproved, false);
    }

    private static RazorpayProperties props(String key, String base, boolean liveApproved, boolean refundHeader) {
        return new RazorpayProperties(true, key, "key-secret-value", "webhook-secret-0123456789", URI.create(base), liveApproved,
                false, null, null, refundHeader);
    }

    @Test
    void liveKeysAreRefusedUnlessLiveModeIsApproved() {
        assertThatThrownBy(() -> PaymentGatewayConfigAccess.validate(props("rzp_live_ABC", "https://api.razorpay.com", false)))
                .hasMessageContaining("live payments are not approved");
        assertThatCode(() -> PaymentGatewayConfigAccess.validate(props("rzp_test_ABC", "https://api.razorpay.com", false)))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> PaymentGatewayConfigAccess.validate(props("something", "https://api.razorpay.com", false)))
                .hasMessageContaining("rzp_test_");
    }

    @Test
    void partialConfigurationAndPlainHttpAreRefused() {
        assertThatThrownBy(() -> PaymentGatewayConfigAccess.validate(new RazorpayProperties(true, "rzp_test_ABC", "", "", null, false,
                false, null, null, false))).hasMessageContaining("partly configured");
        assertThatThrownBy(() -> PaymentGatewayConfigAccess.validate(props("rzp_test_ABC", "http://api.razorpay.com", false)))
                .hasMessageContaining("HTTPS");
        assertThatCode(() -> PaymentGatewayConfigAccess.validate(props("rzp_test_ABC", "http://127.0.0.1:9999", false)))
                .doesNotThrowAnyException();
    }

    @Test
    void noCredentialsMeansOnlinePaymentIsSimplyUnavailable() {
        var gateway = PaymentGatewayConfigAccess.create(new RazorpayProperties(true, "", "", "", null, false, false, null, null, false));
        assertThat(gateway.isAvailable()).isFalse();
        assertThat(gateway.verifyWebhookSignature("{}".getBytes(), "x")).isFalse();
        assertThat(gateway.verifyCheckoutSignature("a", "b", "c")).isFalse();
    }

    @Test
    void theRefundIdempotencyHeaderIsSentOnlyWhenEnabled() {
        var fake = in.caffinogrand.api.support.FakeRazorpay.get();
        fake.reset();
        fake.orders.put("order_HDR1", new java.util.HashMap<>(java.util.Map.of("id", "order_HDR1", "amount", 8000L, "currency", "INR", "status", "created")));
        String pay = (String) fake.pay("order_HDR1", "captured", "netbanking").get("id");
        var mapper = tools.jackson.databind.json.JsonMapper.builder().build();
        var off = new in.caffinogrand.api.payments.razorpay.RazorpayGateway(new RazorpayProperties(true, in.caffinogrand.api.support.FakeRazorpay.KEY_ID,
                in.caffinogrand.api.support.FakeRazorpay.KEY_SECRET, in.caffinogrand.api.support.FakeRazorpay.WEBHOOK_SECRET, URI.create(fake.baseUrl()),
                false, false, null, null, false), mapper);
        var on = new in.caffinogrand.api.payments.razorpay.RazorpayGateway(new RazorpayProperties(true, in.caffinogrand.api.support.FakeRazorpay.KEY_ID,
                in.caffinogrand.api.support.FakeRazorpay.KEY_SECRET, in.caffinogrand.api.support.FakeRazorpay.WEBHOOK_SECRET, URI.create(fake.baseUrl()),
                false, false, null, null, true), mapper);
        var first = off.createRefund(pay, 3000, "rf_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", java.util.Map.of(), "staff:not-sent");
        assertThat(first.amountPaise()).isEqualTo(3000); // paise: ₹30
        assertThat(fake.refundIdempotencyKeys).containsExactly("null"); // header off: never sent (even an invalid internal key)
        on.createRefund(pay, 1000, "rf_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", java.util.Map.of(), "0123456789abcdef0123456789abcdef");
        assertThat(fake.refundIdempotencyKeys).containsExactly("null", "0123456789abcdef0123456789abcdef");
        // Razorpay refuses a second refund with the same receipt: the duplicate guard that works without the header.
        assertThatThrownBy(() -> off.createRefund(pay, 1000, "rf_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", java.util.Map.of(), null))
                .isInstanceOf(in.caffinogrand.api.payments.service.GatewayException.class).hasMessageContaining("Duplicate receipt");
        assertThat(fake.refunds).hasSize(2);
    }

    @Test
    void aRefusedRefundCarriesRazorpaysSanitisedErrorDetail() {
        var fake = in.caffinogrand.api.support.FakeRazorpay.get();
        fake.reset();
        fake.orders.put("order_ERR1", new java.util.HashMap<>(java.util.Map.of("id", "order_ERR1", "amount", 8000L, "currency", "INR", "status", "created")));
        String pay = (String) fake.pay("order_ERR1", "captured", "netbanking").get("id");
        var gateway = new in.caffinogrand.api.payments.razorpay.RazorpayGateway(new RazorpayProperties(true, in.caffinogrand.api.support.FakeRazorpay.KEY_ID,
                in.caffinogrand.api.support.FakeRazorpay.KEY_SECRET, in.caffinogrand.api.support.FakeRazorpay.WEBHOOK_SECRET, URI.create(fake.baseUrl()),
                false, false, null, null, false), tools.jackson.databind.json.JsonMapper.builder().build());
        fake.rejectNextRefund = true;
        var thrown = org.assertj.core.api.Assertions.catchThrowableOfType(in.caffinogrand.api.payments.service.GatewayException.class,
                () -> gateway.createRefund(pay, 8000, "rf_cccccccccccccccccccccccccccccccc", java.util.Map.of(), null));
        assertThat(thrown.isDefinitive()).isTrue();
        assertThat(thrown.getMessage()).isEqualTo("invalid request sent");
        var e = thrown.getProviderError();
        assertThat(e.summary()).isEqualTo("HTTP 400 · BAD_REQUEST_ERROR · source=business · step=payment_initiation · reason=input_validation_failed · field=amount");
        // Razorpay metadata (payment / order ids) is never kept; no credential appears anywhere.
        String all = e.asMap().toString();
        assertThat(all).doesNotContain(pay).doesNotContain("order_FAKEMETA").doesNotContain("metadata")
                .doesNotContain(in.caffinogrand.api.support.FakeRazorpay.KEY_SECRET).doesNotContain(in.caffinogrand.api.support.FakeRazorpay.KEY_ID);
        assertThat(fake.refunds).isEmpty();
    }

    @Test
    void malformedRefundIdempotencyKeysAreRefusedBeforeAnyRequest() {
        // Port 9 (discard) on localhost: if a request were attempted it would fail differently (not definitive).
        var gateway = new in.caffinogrand.api.payments.razorpay.RazorpayGateway(props("rzp_test_ABC", "http://127.0.0.1:9", false, true),
                tools.jackson.databind.json.JsonMapper.builder().build());
        for (String bad : new String[]{"staff:3f2a", "late_payment:1", "has space", "", "x".repeat(65)}) {
            assertThatThrownBy(() -> gateway.createRefund("pay_ABC", 100, "rf_x", java.util.Map.of(), bad))
                    .isInstanceOf(in.caffinogrand.api.payments.service.GatewayException.class)
                    .hasMessage("Invalid refund idempotency key format")
                    .matches(e -> ((in.caffinogrand.api.payments.service.GatewayException) e).isDefinitive());
        }
        assertThat(in.caffinogrand.api.payments.razorpay.RazorpayGateway.IDEMPOTENCY_KEY.matcher(java.util.UUID.randomUUID().toString().replace("-", "")).matches()).isTrue();
    }

    @Test
    void propertiesNeverPrintSecrets() {
        assertThat(props("rzp_test_ABC", "https://api.razorpay.com", false).toString())
                .doesNotContain("key-secret-value").doesNotContain("webhook-secret-0123456789");
    }
}
