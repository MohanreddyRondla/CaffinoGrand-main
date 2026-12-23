package in.caffinogrand.api.auth;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

/** Tests 17–19: CSRF, CORS, absolute session expiry, cookie and header hardening. */
class SecurityConfigurationTest extends WebIntegrationTest {

    @Test
    void stateChangingRequestsWithoutAValidCsrfTokenAreRejected() {
        ApiClient noToken = client().withoutCsrf();
        var res = noToken.post("/api/v1/auth/customer/request-otp", "{\"phone\":\"9876543210\"}");
        assertThat(res.status()).isEqualTo(403);
        assertThat(res.errorCode()).isEqualTo("CSRF_INVALID");
        assertThat(sms.all()).isEmpty();

        ApiClient forged = client().withoutCsrf();
        forged.get("/api/v1/auth/csrf");
        var wrongToken = forged.perform(MockMvcRequestBuilders.post("/api/v1/auth/customer/request-otp")
                .contentType("application/json").content("{\"phone\":\"9876543210\"}")
                .header("X-XSRF-TOKEN", "not-the-token"), true);
        assertThat(wrongToken.errorCode()).isEqualTo("CSRF_INVALID");

        // A logged-in customer's session cookie alone is not enough to change data.
        ApiClient customer = loggedInCustomer("9876543210");
        customer.cookies().remove("XSRF-TOKEN");
        var cookieOnly = customer.withoutCsrf().patch("/api/v1/customers/me", "{\"fullName\":\"Mallory\"}");
        assertThat(cookieOnly.errorCode()).isEqualTo("CSRF_INVALID");

        // With the token copied from the cookie (what the frontend does), the request passes.
        var csrf = client().get("/api/v1/auth/csrf");
        assertThat(csrf.status()).isEqualTo(200);
        // Checked on the cookie object: MockMvc's header formatting drops custom cookie attributes.
        var xsrf = csrf.raw().getCookie("XSRF-TOKEN");
        assertThat(xsrf).isNotNull();
        assertThat(xsrf.isHttpOnly()).isFalse(); // the frontend must be able to read it
        assertThat(xsrf.getAttribute("SameSite")).isEqualTo("Lax");
        var update = client().fromIp("203.0.113.90");
        assertThat(update.get("/api/v1/public/status").status()).isEqualTo(200);
        ApiClient legit = loggedInCustomer("9123456789");
        assertThat(legit.patch("/api/v1/customers/me", "{\"fullName\":\"Asha\"}").status()).isEqualTo(200);
    }

    @Test
    void loginRotatesTheCsrfTokenAndIssuesTheNewOneImmediately() {
        ApiClient c = client();
        c.get("/api/v1/auth/csrf");
        String before = c.cookies().get("XSRF-TOKEN");
        c.post("/api/v1/auth/customer/request-otp", "{\"phone\":\"9876543210\"}");
        var login = c.post("/api/v1/auth/customer/verify-otp",
                "{\"phone\":\"9876543210\",\"code\":\"" + sms.lastOtpFor("+919876543210") + "\"}");
        String after = c.cookies().get("XSRF-TOKEN");
        assertThat(login.raw().getCookie("XSRF-TOKEN")).isNotNull();
        assertThat(after).isNotBlank().isNotEqualTo(before);

        // The very next request may be a POST (e.g. logout) with no extra round trip.
        ApiClient strict = c.withoutCsrf();
        var logout = strict.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .post("/api/v1/auth/customer/logout").header("X-XSRF-TOKEN", after), true);
        assertThat(logout.status()).isEqualTo(200);
    }

    @Test
    void corsAllowsOnlyTheConfiguredFrontendOrigin() throws Exception {
        var allowed = mvc.perform(MockMvcRequestBuilders.options("/api/v1/auth/staff/login")
                .header("Origin", "http://localhost:3000")
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "content-type,x-xsrf-token")).andReturn().getResponse();
        assertThat(allowed.getStatus()).isEqualTo(200);
        assertThat(allowed.getHeader("Access-Control-Allow-Origin")).isEqualTo("http://localhost:3000");
        assertThat(allowed.getHeader("Access-Control-Allow-Credentials")).isEqualTo("true");

        var blocked = mvc.perform(MockMvcRequestBuilders.options("/api/v1/auth/staff/login")
                .header("Origin", "https://evil.example")
                .header("Access-Control-Request-Method", "POST")).andReturn().getResponse();
        assertThat(blocked.getStatus()).isEqualTo(403);
        assertThat(blocked.getHeader("Access-Control-Allow-Origin")).isNull();

        var simple = mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/status").header("Origin", "https://evil.example"))
                .andReturn().getResponse();
        assertThat(simple.getHeader("Access-Control-Allow-Origin")).isNull();
    }

    @Test
    void sessionsExpireAfterTheAbsoluteLifetimeEvenWhenActive() {
        ApiClient customer = loggedInCustomer("9876543210");
        clock.advance(Duration.ofDays(29));
        assertThat(customer.get("/api/v1/auth/customer/me").status()).isEqualTo(200);
        clock.advance(Duration.ofDays(1).plusSeconds(1));
        var expired = customer.get("/api/v1/auth/customer/me");
        assertThat(expired.status()).isEqualTo(401);
        assertThat(expired.errorCode()).isEqualTo("SESSION_EXPIRED");
        // The session is gone for good, not just refused once.
        clock.reset();
        assertThat(customer.get("/api/v1/auth/customer/me").status()).isEqualTo(401);

        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        ApiClient staff = loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
        clock.advance(Duration.ofHours(12).plusSeconds(1));
        assertThat(staff.get("/api/v1/auth/staff/me").errorCode()).isEqualTo("SESSION_EXPIRED");
    }

    @Test
    void sessionCookieIsHardenedAndResponsesCarrySecurityHeaders() {
        ApiClient c = loggedInCustomer("9876543210");
        var me = c.get("/api/v1/auth/customer/me");
        assertThat(me.header("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(me.header("X-Frame-Options")).isEqualTo("DENY");
        assertThat(me.header("Content-Security-Policy")).contains("default-src 'none'");
        assertThat(me.header("Cache-Control")).contains("no-store");
        assertThat(me.header("Referrer-Policy")).isEqualTo("strict-origin-when-cross-origin");

        // Session id is opaque and nothing about the user is in a readable cookie.
        assertThat(c.cookies().keySet()).containsExactlyInAnyOrder("CG_SESSION", "XSRF-TOKEN");
    }
}
