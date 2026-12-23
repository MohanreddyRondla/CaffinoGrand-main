package in.caffinogrand.api.auth;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

/** Tests 9–11: staff login, wrong password, lockout; plus deactivation and password change. */
class StaffAuthTest extends WebIntegrationTest {

    private static final String EMAIL = "manager@caffino.test";

    private ApiClient.Response login(ApiClient c, String email, String password) {
        return c.post("/api/v1/auth/staff/login", "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}");
    }

    @Test
    void staffCanLogInAndSeeTheirRolesAndPermissions() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        ApiClient c = client();
        var res = login(c, "Manager@Caffino.TEST", MANAGER_PASSWORD); // email is case-insensitive
        assertThat(res.status()).isEqualTo(200);
        assertThat(res.<java.util.List<String>>json("$.data.roles")).containsExactly("MANAGER");
        assertThat(c.cookies()).containsKey("CG_SESSION");

        var me = c.get("/api/v1/auth/staff/me");
        assertThat(me.status()).isEqualTo(200);
        assertThat(me.<String>json("$.data.email")).isEqualTo(EMAIL);
        assertThat(jdbc.queryForObject("select last_login_at is not null from users where email = ?", Boolean.class, EMAIL)).isTrue();
    }

    @Test
    void wrongPasswordAndUnknownEmailGetTheSameAnswer() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        var wrong = login(client(), EMAIL, "Not-the-password-1");
        var unknown = login(client().fromIp("203.0.113.40"), "nobody@caffino.test", "Not-the-password-1");
        assertThat(wrong.status()).isEqualTo(unknown.status()).isEqualTo(401);
        assertThat(wrong.errorCode()).isEqualTo(unknown.errorCode()).isEqualTo("INVALID_CREDENTIALS");
        assertThat(wrong.<String>json("$.error.message")).isEqualTo(unknown.<String>json("$.error.message"));
        assertThat(jdbc.queryForObject("select failed_login_count from users where email = ?", Integer.class, EMAIL)).isEqualTo(1);
    }

    @Test
    void repeatedFailuresLockTheAccountTemporarily() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        ApiClient attacker = client().fromIp("198.51.100.50");
        for (int i = 0; i < 5; i++) {
            assertThat(login(attacker, EMAIL, "Wrong-password-" + i).status()).isEqualTo(401);
        }
        assertThat(jdbc.queryForObject("select locked_until is not null from users where email = ?", Boolean.class, EMAIL)).isTrue();

        // Even the right password is refused while locked, with the same generic answer.
        var whileLocked = login(client().fromIp("203.0.113.41"), EMAIL, MANAGER_PASSWORD);
        assertThat(whileLocked.status()).isEqualTo(401);
        assertThat(whileLocked.errorCode()).isEqualTo("INVALID_CREDENTIALS");

        clock.advance(Duration.ofMinutes(15).plusSeconds(1));
        assertThat(login(client().fromIp("203.0.113.42"), EMAIL, MANAGER_PASSWORD).status()).isEqualTo(200);
        assertThat(jdbc.queryForObject("select failed_login_count from users where email = ?", Integer.class, EMAIL)).isZero();
    }

    @Test
    void lockingAnAccountEndsItsExistingSessions() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        ApiClient session = loggedInStaff(EMAIL, MANAGER_PASSWORD);
        ApiClient attacker = client().fromIp("198.51.100.51");
        for (int i = 0; i < 5; i++) {
            login(attacker, EMAIL, "Wrong-password-" + i);
        }
        assertThat(session.get("/api/v1/auth/staff/me").errorCode()).isEqualTo("SESSION_EXPIRED");
    }

    @Test
    void deactivatedStaffCannotLogIn() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        jdbc.update("update staff set active = false");
        var res = login(client(), EMAIL, MANAGER_PASSWORD);
        assertThat(res.status()).isEqualTo(403);
        assertThat(res.errorCode()).isEqualTo("ACCOUNT_DISABLED");
    }

    @Test
    void loginAttemptsPerAccountAreRateLimited() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        for (int i = 0; i < 10; i++) {
            clock.advance(Duration.ofMinutes(16)); // stay clear of the lockout to isolate the rate limit
            login(client().fromIp("198.51.100." + (60 + i)), EMAIL, "Wrong-password-" + i);
        }
        var res = login(client().fromIp("198.51.100.99"), EMAIL, MANAGER_PASSWORD);
        assertThat(res.status()).isEqualTo(429);
    }

    @Test
    void changingThePasswordEndsAllSessionsAndEnforcesThePolicy() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        ApiClient laptop = loggedInStaff(EMAIL, MANAGER_PASSWORD);
        ApiClient tablet = loggedInStaff(EMAIL, MANAGER_PASSWORD);

        var weak = laptop.post("/api/v1/auth/staff/password",
                "{\"currentPassword\":\"" + MANAGER_PASSWORD + "\",\"newPassword\":\"short1\"}");
        assertThat(weak.errorCode()).isEqualTo("WEAK_PASSWORD");
        var wrongCurrent = laptop.post("/api/v1/auth/staff/password",
                "{\"currentPassword\":\"nope-nope-123\",\"newPassword\":\"Another-pass-2026\"}");
        assertThat(wrongCurrent.errorCode()).isEqualTo("CURRENT_PASSWORD_INCORRECT");

        var ok = laptop.post("/api/v1/auth/staff/password",
                "{\"currentPassword\":\"" + MANAGER_PASSWORD + "\",\"newPassword\":\"Another-pass-2026\"}");
        assertThat(ok.status()).isEqualTo(200);
        assertThat(tablet.get("/api/v1/auth/staff/me").status()).isEqualTo(401);
        assertThat(laptop.get("/api/v1/auth/staff/me").status()).isEqualTo(401);
        assertThat(login(client().fromIp("203.0.113.43"), EMAIL, MANAGER_PASSWORD).status()).isEqualTo(401);
        assertThat(login(client().fromIp("203.0.113.44"), EMAIL, "Another-pass-2026").status()).isEqualTo(200);
        assertThat(jdbc.queryForObject("select password_hash from users where email = ?", String.class, EMAIL)).startsWith("{bcrypt}");
    }

    @Test
    void staffLogoutEndsTheSession() {
        createStaff(EMAIL, MANAGER_PASSWORD, "MANAGER");
        ApiClient c = loggedInStaff(EMAIL, MANAGER_PASSWORD);
        assertThat(c.post("/api/v1/auth/staff/logout", null).status()).isEqualTo(200);
        assertThat(c.get("/api/v1/auth/staff/me").status()).isEqualTo(401);
    }
}
