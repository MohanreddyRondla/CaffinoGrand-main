package in.caffinogrand.api.auth;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/** Test 19 (idle part): a session unused for longer than the idle timeout is expired by Spring Session. */
@TestPropertySource(properties = "caffino.auth.customer-session.idle-timeout=PT2S")
class IdleSessionTimeoutTest extends WebIntegrationTest {

    @Test
    void idleSessionsExpire() throws InterruptedException {
        ApiClient c = loggedInCustomer("9876543210");
        assertThat(c.get("/api/v1/auth/customer/me").status()).isEqualTo(200);
        Thread.sleep(3_000);
        var res = c.get("/api/v1/auth/customer/me");
        assertThat(res.status()).isEqualTo(401);
        assertThat(res.errorCode()).isEqualTo("SESSION_EXPIRED");
    }
}
