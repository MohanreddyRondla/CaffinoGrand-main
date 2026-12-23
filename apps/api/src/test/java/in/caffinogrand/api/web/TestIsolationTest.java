package in.caffinogrand.api.web;

import in.caffinogrand.api.payments.service.PaymentGateway;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The application imports the repository-root .env. When a developer has real Razorpay Test Mode keys there,
 * the test suite must still never talk to Razorpay (regression, 2026-11-12: one test created a real Test Mode
 * order). Only RazorpayPaymentsApiTest enables a provider, and it points at the in-process fake.
 */
class TestIsolationTest extends WebIntegrationTest {

    @Autowired
    PaymentGateway gateway;

    @Test
    void testsNeverUseRealPaymentKeys() {
        assertThat(gateway.isAvailable()).isFalse();
        assertThat(gateway.provider()).isEqualTo("NONE");
    }
}
