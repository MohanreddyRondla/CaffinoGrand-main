package in.caffinogrand.api.support;

import in.caffinogrand.api.staff.domain.Staff;
import in.caffinogrand.api.users.domain.User;
import in.caffinogrand.api.users.repository.RoleRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Base for full-stack API tests: the real filter chain (Spring Session on Redis, CSRF, CORS,
 * method security) over MockMvc, PostgreSQL with all migrations, and Redis.
 */
@SpringBootTest(properties = {
        "caffino.auth.otp.hmac-secret=test-only-otp-hmac-secret-0123456789abcdef",
        "caffino.sms.provider=DEVELOPMENT",
        "caffino.cors.allowed-origins=http://localhost:3000",
        "server.servlet.session.cookie.secure=false",
        "caffino.bootstrap.owner-email=",
        "spring.session.data.redis.cleanup-cron=-",
        // Never use a developer's real Razorpay keys from .env: tests run without a provider unless they set the fake one.
        "caffino.razorpay.enabled=false", "caffino.razorpay.key-id=", "caffino.razorpay.key-secret=", "caffino.razorpay.webhook-secret="
})
@AutoConfigureMockMvc
@Import(WebTestConfig.class)
public abstract class WebIntegrationTest {

    protected static final String OWNER_PASSWORD = "Owner-pass-2026x";
    protected static final String MANAGER_PASSWORD = "Manager-pass-2026x";
    protected static final String KITCHEN_PASSWORD = "Kitchen-pass-2026x";

    @Autowired
    protected MockMvc mvc;
    @Autowired
    protected JdbcTemplate jdbc;
    @Autowired
    protected MutableClock clock;
    @Autowired
    protected RecordingSmsProvider sms;
    @Autowired
    protected TransactionTemplate tx;
    @Autowired
    protected EntityManager em;
    @Autowired
    protected PasswordEncoder encoder;
    @Autowired
    protected RoleRepository roles;
    @Autowired
    private RedisConnectionFactory redis;

    @BeforeEach
    void resetState() {
        clock.reset();
        sms.clear();
        try (var connection = redis.getConnection()) {
            connection.serverCommands().flushDb(); // rate-limit counters and sessions
        }
    }

    @AfterEach
    void cleanDatabase() {
        jdbc.execute("""
                TRUNCATE users, customers, customer_addresses, customer_notification_preferences, staff,
                         user_roles, verification_codes, audit_logs, notifications
                CASCADE""");
    }

    protected ApiClient client() {
        return new ApiClient(mvc);
    }

    // ------------------------------------------------------------------ customers

    /** Logs a customer in through the real OTP flow. */
    protected ApiClient loggedInCustomer(String tenDigitPhone) {
        ApiClient c = client();
        var requested = c.post("/api/v1/auth/customer/request-otp", "{\"phone\":\"" + tenDigitPhone + "\"}");
        if (requested.status() != 202) throw new AssertionError("request-otp failed: " + requested.body());
        String code = sms.lastOtpFor("+91" + tenDigitPhone);
        var verified = c.post("/api/v1/auth/customer/verify-otp",
                "{\"phone\":\"" + tenDigitPhone + "\",\"code\":\"" + code + "\"}");
        if (verified.status() != 200) throw new AssertionError("verify-otp failed: " + verified.body());
        return c;
    }

    // ------------------------------------------------------------------ staff

    protected UUID createStaff(String email, String password, String... roleCodes) {
        return tx.execute(status -> {
            User user = User.staff(email);
            user.setPasswordHash(encoder.encode(password));
            for (String code : roleCodes) {
                user.grant(roles.findByCode(code).orElseThrow(), null);
            }
            em.persist(user);
            Staff staff = new Staff(user, email.split("@")[0]);
            em.persist(staff);
            return staff.getId();
        });
    }

    protected ApiClient loggedInStaff(String email, String password) {
        ApiClient c = client();
        var res = c.post("/api/v1/auth/staff/login", "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}");
        if (res.status() != 200) throw new AssertionError("staff login failed: " + res.body());
        return c;
    }

    protected List<Map<String, Object>> auditRows(String action) {
        return jdbc.queryForList("select * from audit_logs where action = ? order by created_at", action);
    }
}
