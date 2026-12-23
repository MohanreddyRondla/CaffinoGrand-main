package in.caffinogrand.api.auth;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

/** Tests 1–8 and 16: customer OTP login, limits, sessions, logout and data isolation. */
class CustomerOtpAuthTest extends WebIntegrationTest {

    private static final String PHONE = "9876543210";
    private static final String E164 = "+919876543210";

    private ApiClient.Response requestOtp(ApiClient c, String phone) {
        return c.post("/api/v1/auth/customer/request-otp", "{\"phone\":\"" + phone + "\"}");
    }

    private ApiClient.Response verify(ApiClient c, String phone, String code) {
        return c.post("/api/v1/auth/customer/verify-otp", "{\"phone\":\"" + phone + "\",\"code\":\"" + code + "\"}");
    }

    private static String wrong(String code) {
        return code.equals("000000") ? "111111" : "000000";
    }

    @Test
    void successfulVerificationRegistersTheCustomerAndCreatesASession() {
        ApiClient c = client();
        var requested = requestOtp(c, PHONE);
        assertThat(requested.status()).isEqualTo(202);
        assertThat(requested.<String>json("$.data.maskedPhone")).isEqualTo("+91******3210");
        assertThat(requested.body()).doesNotContain(sms.lastOtpFor(E164)); // OTP never returned by the API

        var verified = verify(c, PHONE, sms.lastOtpFor(E164));
        assertThat(verified.status()).isEqualTo(200);
        assertThat(verified.<Boolean>json("$.data.newCustomer")).isTrue();
        assertThat(verified.<String>json("$.data.customer.phone")).isEqualTo(E164);
        assertThat(c.cookies()).containsKey("CG_SESSION");
        assertThat(String.join("\n", verified.setCookies())).contains("CG_SESSION=").contains("HttpOnly").contains("SameSite=Lax");

        var me = c.get("/api/v1/auth/customer/me");
        assertThat(me.status()).isEqualTo(200);
        assertThat(me.<String>json("$.data.phone")).isEqualTo(E164);

        // Second login: same account, not new.
        ApiClient again = client().fromIp("203.0.113.11");
        clock.advance(Duration.ofMinutes(2));
        requestOtp(again, PHONE);
        assertThat(verify(again, PHONE, sms.lastOtpFor(E164)).<Boolean>json("$.data.newCustomer")).isFalse();
        assertThat(jdbc.queryForObject("select count(*) from customers", Long.class)).isEqualTo(1);
    }

    @Test
    void otpIsStoredOnlyAsAnHmacHash() {
        requestOtp(client(), PHONE);
        String code = sms.lastOtpFor(E164);
        String stored = jdbc.queryForObject("select code_hash from verification_codes", String.class);
        assertThat(stored).hasSize(64).matches("[0-9a-f]{64}").doesNotContain(code);
        assertThat(code).matches("\\d{6}");
    }

    @Test
    void incorrectOtpIsRejectedAndCounted() {
        ApiClient c = client();
        requestOtp(c, PHONE);
        var res = verify(c, PHONE, wrong(sms.lastOtpFor(E164)));
        assertThat(res.status()).isEqualTo(400);
        assertThat(res.errorCode()).isEqualTo("OTP_INVALID");
        assertThat(c.cookies()).doesNotContainKey("CG_SESSION");
        assertThat(jdbc.queryForObject("select attempt_count from verification_codes", Integer.class)).isEqualTo(1);
    }

    @Test
    void expiredOtpIsRejected() {
        ApiClient c = client();
        requestOtp(c, PHONE);
        String code = sms.lastOtpFor(E164);
        clock.advance(Duration.ofMinutes(5).plusSeconds(1));
        var res = verify(c, PHONE, code);
        assertThat(res.errorCode()).isEqualTo("OTP_EXPIRED");
        // The expired code is now invalidated: a retry gets the generic error.
        assertThat(verify(c, PHONE, code).errorCode()).isEqualTo("OTP_INVALID");
    }

    @Test
    void anOtpCannotBeUsedTwice() {
        ApiClient first = client();
        requestOtp(first, PHONE);
        String code = sms.lastOtpFor(E164);
        assertThat(verify(first, PHONE, code).status()).isEqualTo(200);

        var replay = verify(client().fromIp("203.0.113.12"), PHONE, code);
        assertThat(replay.status()).isEqualTo(400);
        assertThat(replay.errorCode()).isEqualTo("OTP_INVALID");
    }

    @Test
    void tooManyWrongAttemptsInvalidateTheCode() {
        ApiClient c = client();
        requestOtp(c, PHONE);
        String code = sms.lastOtpFor(E164);
        for (int i = 1; i <= 4; i++) {
            assertThat(verify(c, PHONE, wrong(code)).errorCode()).isEqualTo("OTP_INVALID");
        }
        assertThat(verify(c, PHONE, wrong(code)).errorCode()).isEqualTo("OTP_ATTEMPTS_EXCEEDED");
        // Even the correct code no longer works.
        assertThat(verify(c, PHONE, code).errorCode()).isEqualTo("OTP_INVALID");
        assertThat(jdbc.queryForObject("select invalidated_at is not null from verification_codes", Boolean.class)).isTrue();
    }

    @Test
    void resendIsRestrictedByCooldownAndHourlyCap() {
        ApiClient c = client();
        assertThat(requestOtp(c, PHONE).status()).isEqualTo(202);

        var tooSoon = requestOtp(c, PHONE);
        assertThat(tooSoon.status()).isEqualTo(429);
        assertThat(tooSoon.errorCode()).isEqualTo("OTP_RESEND_TOO_SOON");
        assertThat(Integer.parseInt(tooSoon.header("Retry-After"))).isBetween(1, 60);

        for (int i = 2; i <= 5; i++) {
            clock.advance(Duration.ofSeconds(61));
            assertThat(requestOtp(c, PHONE).status()).as("send #" + i).isEqualTo(202);
        }
        clock.advance(Duration.ofSeconds(61));
        assertThat(requestOtp(c, PHONE).errorCode()).isEqualTo("OTP_LIMIT_REACHED");
        assertThat(sms.countFor(E164)).isEqualTo(5);

        // A resend replaces the previous code: only the latest one is live.
        assertThat(jdbc.queryForObject(
                "select count(*) from verification_codes where consumed_at is null and invalidated_at is null", Long.class))
                .isEqualTo(1);
    }

    @Test
    void requestsPerIpAreRateLimited() {
        ApiClient c = client().fromIp("198.51.100.7");
        for (int i = 0; i < 10; i++) {
            assertThat(requestOtp(c, "98765432" + String.format("%02d", i)).status()).isEqualTo(202);
        }
        var limited = requestOtp(c, "9876543299");
        assertThat(limited.status()).isEqualTo(429);
        assertThat(limited.errorCode()).isEqualTo("RATE_LIMITED");
    }

    @Test
    void responsesDoNotRevealWhetherANumberIsRegistered() {
        loggedInCustomer(PHONE); // registered
        clock.advance(Duration.ofMinutes(2));
        var known = requestOtp(client().fromIp("203.0.113.20"), PHONE);
        var unknown = requestOtp(client().fromIp("203.0.113.21"), "9123456780");
        assertThat(known.status()).isEqualTo(unknown.status()).isEqualTo(202);
        assertThat(known.<Integer>json("$.data.expiresInSeconds")).isEqualTo(unknown.<Integer>json("$.data.expiresInSeconds"));
        assertThat(known.body().replaceAll("\"maskedPhone\":\"[^\"]+\"", "").replaceAll("\"timestamp\":\"[^\"]+\"", ""))
                .isEqualTo(unknown.body().replaceAll("\"maskedPhone\":\"[^\"]+\"", "").replaceAll("\"timestamp\":\"[^\"]+\"", ""));
    }

    @Test
    void invalidPhoneNumbersAreRejected() {
        assertThat(requestOtp(client(), "12345").errorCode()).isEqualTo("INVALID_PHONE");
        assertThat(requestOtp(client(), "5876543210").errorCode()).isEqualTo("INVALID_PHONE");
    }

    @Test
    void disabledCustomersCannotLogIn() {
        loggedInCustomer(PHONE);
        jdbc.update("update users set status = 'DISABLED' where phone_e164 = ?", E164);
        clock.advance(Duration.ofMinutes(2));
        ApiClient c = client().fromIp("203.0.113.30");
        requestOtp(c, PHONE);
        var res = verify(c, PHONE, sms.lastOtpFor(E164));
        assertThat(res.status()).isEqualTo(403);
        assertThat(res.errorCode()).isEqualTo("ACCOUNT_DISABLED");
        assertThat(c.cookies()).doesNotContainKey("CG_SESSION");
    }

    @Test
    void logoutEndsTheSession() {
        ApiClient c = loggedInCustomer(PHONE);
        String oldSession = c.cookies().get("CG_SESSION");
        assertThat(c.post("/api/v1/auth/customer/logout", null).status()).isEqualTo(200);
        assertThat(c.cookies()).doesNotContainKey("CG_SESSION");
        assertThat(c.get("/api/v1/auth/customer/me").status()).isEqualTo(401);

        // Replaying the old cookie does not work either.
        ApiClient replay = client();
        replay.cookies().put("CG_SESSION", oldSession);
        var res = replay.get("/api/v1/auth/customer/me");
        assertThat(res.status()).isEqualTo(401);
        assertThat(res.errorCode()).isEqualTo("SESSION_EXPIRED");
    }

    @Test
    void sessionIdChangesAtLogin() {
        ApiClient c = client();
        c.get("/api/v1/auth/csrf");
        c.cookies().put("CG_SESSION", "YXR0YWNrZXItY2hvc2VuLWlk"); // attacker-chosen id (session fixation)
        requestOtp(c, PHONE);
        verify(c, PHONE, sms.lastOtpFor(E164));
        assertThat(c.cookies().get("CG_SESSION")).isNotEqualTo("YXR0YWNrZXItY2hvc2VuLWlk");
        assertThat(c.get("/api/v1/auth/customer/me").status()).isEqualTo(200);
    }

    @Test
    void customersCanOnlySeeTheirOwnSavedData() {
        ApiClient alice = loggedInCustomer("9876543210");
        ApiClient bob = loggedInCustomer("9123456789");

        var created = alice.post("/api/v1/customers/me/addresses", """
                {"label":"Home","line1":"Line 1","city":"Karimnagar","state":"Telangana","postalCode":"505001","isDefault":true}""");
        assertThat(created.status()).isEqualTo(201);
        String aliceAddress = created.json("$.data.id");

        assertThat(alice.get("/api/v1/customers/me/addresses/" + aliceAddress).status()).isEqualTo(200);
        assertThat(bob.get("/api/v1/customers/me/addresses/" + aliceAddress).status()).isEqualTo(404);
        assertThat(bob.delete("/api/v1/customers/me/addresses/" + aliceAddress).status()).isEqualTo(404);
        assertThat(bob.get("/api/v1/customers/me/addresses").<java.util.List<?>>json("$.data")).isEmpty();
        assertThat(bob.get("/api/v1/customers/me").<String>json("$.data.phone")).isEqualTo("+919123456789");

        var updated = bob.patch("/api/v1/customers/me", "{\"fullName\":\"Bob\",\"vehicleNumber\":\"ts 02 ab 1234\"}");
        assertThat(updated.<String>json("$.data.vehicleNumber")).isEqualTo("TS02AB1234");
        assertThat(alice.get("/api/v1/customers/me").<String>json("$.data.fullName")).isNull();
    }
}
