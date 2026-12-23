package in.caffinogrand.api.auth;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Test 20: security events are audited, without secrets. */
class AuditEventsTest extends WebIntegrationTest {

    @Test
    void customerEventsAreAudited() {
        ApiClient c = client();
        c.post("/api/v1/auth/customer/request-otp", "{\"phone\":\"9876543210\"}");
        String code = sms.lastOtpFor("+919876543210");
        c.post("/api/v1/auth/customer/verify-otp", "{\"phone\":\"9876543210\",\"code\":\"" + (code.equals("000000") ? "111111" : "000000") + "\"}");
        c.post("/api/v1/auth/customer/verify-otp", "{\"phone\":\"9876543210\",\"code\":\"" + code + "\"}");
        c.post("/api/v1/auth/customer/logout", null);

        assertThat(auditRows("customer.login_failed")).singleElement()
                .satisfies(r -> assertThat(r.get("after_state").toString()).contains("+91******3210").contains("OTP_INVALID"));
        assertThat(auditRows("customer.registered")).hasSize(1);
        assertThat(auditRows("customer.login")).singleElement().satisfies(r -> {
            assertThat(r.get("actor_user_id")).isNotNull();
            assertThat(r.get("ip_address")).isEqualTo("203.0.113.10");
        });
        assertThat(auditRows("customer.logout")).hasSize(1);
        assertNoSecrets(code);
    }

    @Test
    void staffEventsAreAudited() {
        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        UUID managerId = createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        ApiClient attacker = client().fromIp("198.51.100.70");
        for (int i = 0; i < 5; i++) {
            attacker.post("/api/v1/auth/staff/login", "{\"email\":\"manager@caffino.test\",\"password\":\"Wrong-pass-" + i + "\"}");
        }
        ApiClient owner = loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
        owner.patch("/api/v1/admin/staff/" + managerId, "{\"unlock\":true}");
        owner.patch("/api/v1/admin/staff/" + managerId + "/roles", "{\"roles\":[\"KITCHEN_STAFF\"]}");
        owner.patch("/api/v1/admin/staff/" + managerId, "{\"active\":false}");
        owner.patch("/api/v1/admin/staff/" + managerId, "{\"active\":true}");
        owner.put("/api/v1/admin/staff/" + managerId + "/password", "{\"newPassword\":\"Reset-pass-2026x\"}");
        var created = owner.post("/api/v1/admin/staff",
                "{\"email\":\"new@caffino.test\",\"displayName\":\"New\",\"roles\":[\"KITCHEN_STAFF\"],\"temporaryPassword\":\"Temp-pass-2026x\"}");
        assertThat(created.status()).isEqualTo(201);
        owner.post("/api/v1/auth/staff/password", "{\"currentPassword\":\"" + OWNER_PASSWORD + "\",\"newPassword\":\"Brand-new-pass-2026\"}");

        assertThat(auditRows("staff.login_failed")).hasSize(5);
        assertThat(auditRows("staff.account_locked")).hasSize(1);
        assertThat(auditRows("staff.login")).hasSize(1);
        assertThat(auditRows("staff.unlocked")).hasSize(1);
        assertThat(auditRows("staff.roles_changed")).singleElement().satisfies(r -> {
            assertThat(r.get("before_state").toString()).contains("MANAGER");
            assertThat(r.get("after_state").toString()).contains("KITCHEN_STAFF");
        });
        assertThat(auditRows("staff.deactivated")).hasSize(1);
        assertThat(auditRows("staff.activated")).hasSize(1);
        assertThat(auditRows("staff.password_reset")).hasSize(1);
        assertThat(auditRows("staff.created")).hasSize(1);
        assertThat(auditRows("staff.password_changed")).hasSize(1);
        assertNoSecrets(OWNER_PASSWORD, MANAGER_PASSWORD, "Reset-pass-2026x", "Temp-pass-2026x", "Brand-new-pass-2026", "{bcrypt}");
    }

    private void assertNoSecrets(String... secrets) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "select coalesce(before_state::text, '') || ' ' || coalesce(after_state::text, '') as data from audit_logs");
        String all = rows.stream().map(r -> r.get("data").toString()).reduce("", String::concat);
        for (String secret : secrets) {
            assertThat(all).doesNotContain(secret);
        }
        // No field named like a secret, and no session or CSRF values.
        assertThat(all.toLowerCase()).doesNotContain("\"password\":").doesNotContain("\"otp\":")
                .doesNotContain("cg_session").doesNotContain("xsrf");
    }
}
