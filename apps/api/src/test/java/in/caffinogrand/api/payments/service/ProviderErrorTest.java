package in.caffinogrand.api.payments.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Sanitising provider error detail before it is logged or stored (no Spring, no network). */
class ProviderErrorTest {

    @Test
    void keepsRazorpaysPlainDiagnosticFields() {
        ProviderError e = ProviderError.of(400, "BAD_REQUEST_ERROR", "invalid request sent", "business", "payment_initiation",
                "input_validation_failed", "amount");
        assertThat(e.asMap()).containsEntry("httpStatus", 400).containsEntry("code", "BAD_REQUEST_ERROR")
                .containsEntry("description", "invalid request sent").containsEntry("source", "business")
                .containsEntry("step", "payment_initiation").containsEntry("reason", "input_validation_failed").containsEntry("field", "amount");
        assertThat(e.summary()).isEqualTo("HTTP 400 · BAD_REQUEST_ERROR · source=business · step=payment_initiation · reason=input_validation_failed · field=amount");
    }

    @Test
    void redactsPersonalAndPaymentData() {
        assertThat(ProviderError.clean("Refund for asha.rao@example.com failed")).isEqualTo("Refund for [redacted] failed");
        assertThat(ProviderError.clean("Customer +91 98765 43210 not reachable")).doesNotContain("98765").contains("[redacted]");
        assertThat(ProviderError.clean("Card 4111 1111 1111 1111 declined")).isEqualTo("Card [redacted] declined");
        assertThat(ProviderError.clean("Account 50100012345678 closed")).isEqualTo("Account [redacted] closed");
        assertThat(ProviderError.clean("payment pay_TzIXdqXWabc is not refundable")).isEqualTo("payment [redacted] is not refundable");
        assertThat(ProviderError.clean("key rzp_test_ABCDEF123 invalid")).isEqualTo("key [redacted] invalid");
        assertThat(ProviderError.clean("see https://example.com/x?token=1")).isEqualTo("see [redacted]");
        assertThat(ProviderError.clean("key rzp_live_ABCDEF123 invalid")).isEqualTo("key [redacted] invalid");
        // Plain diagnostic codes that merely start like an id prefix are kept.
        assertThat(ProviderError.clean("order_not_found")).isEqualTo("order_not_found");
        assertThat(ProviderError.clean("payment_initiation")).isEqualTo("payment_initiation");
        // Anything that is not plain text (JSON, markup, quotes) is dropped entirely.
        assertThat(ProviderError.clean("{\"secret\":\"x\"}")).isEqualTo("[redacted]");
        assertThat(ProviderError.clean("<script>alert(1)</script>")).isEqualTo("[redacted]");
    }

    @Test
    void trimsLongValuesAndIgnoresEmptyOnes() {
        assertThat(ProviderError.clean("x".repeat(500))).hasSize(121).endsWith("…");
        assertThat(ProviderError.clean("  ")).isNull();
        assertThat(ProviderError.clean("NA")).isNull();
        assertThat(ProviderError.clean("line1\nline2")).isEqualTo("line1 line2");
        assertThat(ProviderError.of(400, null, null, null, null, null, null).isEmpty()).isTrue();
    }
}
