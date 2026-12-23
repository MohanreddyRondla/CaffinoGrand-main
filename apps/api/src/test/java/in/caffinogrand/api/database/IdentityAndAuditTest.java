package in.caffinogrand.api.database;

import in.caffinogrand.api.audit.domain.AuditLog;
import in.caffinogrand.api.auth.domain.VerificationChannel;
import in.caffinogrand.api.auth.domain.VerificationCode;
import in.caffinogrand.api.auth.domain.VerificationPurpose;
import in.caffinogrand.api.auth.repository.VerificationCodeRepository;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.customers.domain.CustomerNotificationPreference;
import in.caffinogrand.api.notifications.domain.Notification;
import in.caffinogrand.api.notifications.domain.NotificationCategory;
import in.caffinogrand.api.notifications.domain.NotificationChannel;
import in.caffinogrand.api.staff.domain.Staff;
import in.caffinogrand.api.support.DatabaseIntegrationTest;
import in.caffinogrand.api.users.domain.Role;
import in.caffinogrand.api.users.domain.User;
import in.caffinogrand.api.users.repository.RoleRepository;
import in.caffinogrand.api.users.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Identity, access, OTP storage, notifications and the append-only audit log. */
class IdentityAndAuditTest extends DatabaseIntegrationTest {

    private static final String HASH = "0123456789abcdef".repeat(4);

    @Autowired
    UserRepository users;
    @Autowired
    RoleRepository roles;
    @Autowired
    VerificationCodeRepository codes;

    @Test
    void staffUserGetsPermissionsThroughRoles() {
        UUID userId = inTx(() -> {
            User user = newStaffUser("Kitchen@Example.test");
            user.grant(roles.findByCode(Role.KITCHEN_STAFF).orElseThrow(), null);
            em.persist(new Staff(user, "Kitchen One"));
            return user.getId();
        });
        assertThat(roles.findPermissionCodesForUser(userId))
                .containsExactly("orders.accept", "orders.hand_over", "orders.prepare", "orders.view");
        assertThat(users.findByEmail("kitchen@example.test")).isPresent(); // citext: case-insensitive
        assertThat(users.findByEmail("KITCHEN@EXAMPLE.TEST")).isPresent();
        assertThat(users.findByEmail("other@example.test")).isEmpty();

        assertViolates("ux_user_roles", () -> inTx(() ->
                users.findById(userId).orElseThrow().grant(roles.findByCode(Role.KITCHEN_STAFF).orElseThrow(), null)));
    }

    @Test
    void phoneNumbersAreUniqueAndValidAndCustomersNeedOne() {
        inTx(() -> newCustomer("+919000000001"));
        assertViolates("ux_users_phone", () -> inTx(() -> newCustomer("+919000000001")));
        assertViolates("ck_users_phone_format", () -> inTx(() -> newCustomer("9000000002")));
        assertViolates("ck_users_customer_phone", () -> inTx(() -> em.persist(User.customer(null))));
        assertViolates("ux_customers_user", () -> inTx(() -> {
            Customer existing = em.createQuery("select c from Customer c", Customer.class).getSingleResult();
            em.persist(new Customer(existing.getUser()));
        }));
    }

    @Test
    void plaintextPasswordsAreRejected() {
        assertViolates("ck_users_password_hash", () -> inTx(() -> {
            User u = User.staff("owner@example.test");
            u.setPasswordHash("Secret@123-plaintext-password");
            em.persist(u);
        }));
    }

    @Test
    void otpCodesAreStoredHashedOneLiveCodePerPhoneWithAttemptLimits() {
        inTx(() -> em.persist(code("+919000000001", HASH)));
        assertViolates("ck_vc_hash", () -> inTx(() -> em.persist(code("+919000000002", "123456"))));
        assertViolates("ux_vc_one_active", () -> inTx(() -> em.persist(code("+919000000001", HASH))));

        // Issuing a new code: invalidate the old one first, in the same transaction.
        inTx(() -> {
            codes.invalidateActive("+919000000001", VerificationPurpose.LOGIN, Instant.now());
            em.persist(code("+919000000001", HASH));
        });
        assertThat(codes.countByPhoneE164AndCreatedAtAfter("+919000000001", Instant.now().minusSeconds(60))).isEqualTo(2);

        assertViolates("ck_vc_attempts", () -> inTx(() -> {
            VerificationCode live = codes.findActiveForUpdate("+919000000001", VerificationPurpose.LOGIN).orElseThrow();
            live.setAttemptCount(live.getMaxAttempts() + 1);
        }));
    }

    private static VerificationCode code(String phone, String hash) {
        VerificationCode c = new VerificationCode();
        c.setPhoneE164(phone);
        c.setPurpose(VerificationPurpose.LOGIN);
        c.setChannel(VerificationChannel.SMS);
        c.setCodeHash(hash);
        c.setMaxAttempts(5);
        c.setExpiresAt(Instant.now().plus(Duration.ofMinutes(5)));
        return c;
    }

    @Test
    void notificationPreferencesAreUniqueAndOutboxPayloadIsJson() {
        inTx(() -> {
            Customer customer = newCustomer("+919000000001");
            customer.getNotificationPreferences().add(new CustomerNotificationPreference(
                    customer, NotificationChannel.WHATSAPP, NotificationCategory.ORDER_UPDATES, true));
            Notification n = new Notification();
            n.setUser(customer.getUser());
            n.setChannel(NotificationChannel.WHATSAPP);
            n.setRecipient("+919000000001");
            n.setTemplateCode("order_accepted");
            n.setCategory(NotificationCategory.ORDER_UPDATES);
            n.setPayload("{\"orderNumber\": 12}");
            em.persist(n);
        });
        assertThat(jdbc.queryForObject("select payload->>'orderNumber' from notifications", String.class)).isEqualTo("12");

        assertViolates("ux_customer_notification_pref", () -> inTx(() -> {
            Customer c = em.createQuery("select c from Customer c", Customer.class).getSingleResult();
            c.getNotificationPreferences().add(new CustomerNotificationPreference(
                    c, NotificationChannel.WHATSAPP, NotificationCategory.ORDER_UPDATES, false));
        }));
        assertViolates("ck_cnp_channel", () -> inTx(() -> {
            Customer c = em.createQuery("select c from Customer c", Customer.class).getSingleResult();
            c.getNotificationPreferences().add(new CustomerNotificationPreference(
                    c, NotificationChannel.IN_APP, NotificationCategory.MARKETING, true));
        }));
    }

    @Test
    void auditLogIsAppendOnly() {
        UUID id = inTx(() -> {
            AuditLog log = new AuditLog();
            log.setActorType(ActorType.STAFF);
            log.setAction("order.reject");
            log.setEntityType("order");
            log.setEntityId(UUID.randomUUID());
            log.setAfterState("{\"status\":\"REJECTED\"}");
            em.persist(log);
            return log.getId();
        });
        assertThat(jdbc.queryForObject("select after_state->>'status' from audit_logs where id = ?", String.class, id))
                .isEqualTo("REJECTED");
        assertViolates("append-only", () -> jdbc.update("update audit_logs set action = 'x' where id = ?", id));
        assertViolates("append-only", () -> jdbc.update("delete from audit_logs where id = ?", id));
    }

    @Test
    void deletingAStaffUserKeepsTheirAuditEntries() {
        UUID logId = inTx(() -> {
            User staff = newStaffUser("leaver@example.test");
            AuditLog log = new AuditLog();
            log.setActorType(ActorType.STAFF);
            log.setActor(staff);
            log.setAction("menu_item.update");
            log.setEntityType("menu_item");
            em.persist(log);
            return log.getId();
        });
        jdbc.update("delete from users where email = 'leaver@example.test'");
        assertThat(jdbc.queryForObject("select actor_user_id is null from audit_logs where id = ?", Boolean.class, logId)).isTrue();
    }
}
