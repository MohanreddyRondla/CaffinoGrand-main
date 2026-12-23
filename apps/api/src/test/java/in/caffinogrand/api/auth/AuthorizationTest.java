package in.caffinogrand.api.auth;

import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Tests 12–15: role matrix enforced on the server, and unauthenticated access. */
class AuthorizationTest extends WebIntegrationTest {

    private static final String OWNER = "owner@caffino.test";
    private static final String MANAGER = "manager@caffino.test";
    private static final String KITCHEN = "kitchen@caffino.test";

    private static final String NEW_STAFF = """
            {"email":"%s","displayName":"New Person","roles":["KITCHEN_STAFF"],"temporaryPassword":"Temp-pass-2026x"}""";

    private List<String> permissions(ApiClient c) {
        return c.get("/api/v1/auth/staff/me").json("$.data.permissions");
    }

    @Test
    void ownerHasFullAdministrativeAccess() {
        createStaff(OWNER, OWNER_PASSWORD, "OWNER");
        ApiClient owner = loggedInStaff(OWNER, OWNER_PASSWORD);

        assertThat(permissions(owner)).contains("staff.manage", "settings.manage", "audit.view", "payments.refund",
                "orders.reject", "reports.view", "menu.manage", "party_hall.manage").noneMatch(p -> p.startsWith("customer."));

        assertThat(owner.get("/api/v1/admin/staff").status()).isEqualTo(200);
        var created = owner.post("/api/v1/admin/staff", NEW_STAFF.formatted("cook@caffino.test"));
        assertThat(created.status()).isEqualTo(201);
        String id = created.json("$.data.id");
        assertThat(owner.patch("/api/v1/admin/staff/" + id + "/roles", "{\"roles\":[\"MANAGER\"]}").<List<String>>json("$.data.roles"))
                .containsExactly("MANAGER");
        assertThat(owner.patch("/api/v1/admin/staff/" + id, "{\"active\":false}").<Boolean>json("$.data.active")).isFalse();
        assertThat(owner.put("/api/v1/admin/staff/" + id + "/password", "{\"newPassword\":\"Reset-pass-2026x\"}").status())
                .isEqualTo(204);
    }

    @Test
    void managerRunsOperationsButCannotManageStaffSettingsOrAudit() {
        createStaff(MANAGER, MANAGER_PASSWORD, "MANAGER");
        UUID kitchenId = createStaff(KITCHEN, KITCHEN_PASSWORD, "KITCHEN_STAFF");
        ApiClient manager = loggedInStaff(MANAGER, MANAGER_PASSWORD);

        assertThat(permissions(manager))
                .contains("orders.view", "orders.accept", "orders.reject", "orders.prepare", "orders.hand_over",
                        "table_bookings.manage", "party_hall.manage", "menu.manage", "menu.toggle_availability",
                        "customers.view", "reports.view")
                .doesNotContain("staff.manage", "settings.manage", "audit.view", "customers.export");

        assertThat(manager.get("/api/v1/admin/staff").status()).isEqualTo(200); // may view the team
        assertThat(manager.post("/api/v1/admin/staff", NEW_STAFF.formatted("x@caffino.test")).errorCode()).isEqualTo("FORBIDDEN");
        assertThat(manager.patch("/api/v1/admin/staff/" + kitchenId, "{\"active\":false}").status()).isEqualTo(403);
        assertThat(manager.patch("/api/v1/admin/staff/" + kitchenId + "/roles", "{\"roles\":[\"OWNER\"]}").status()).isEqualTo(403);
        assertThat(jdbc.queryForObject("select count(*) from staff", Long.class)).isEqualTo(2);
    }

    @Test
    void kitchenStaffOnlyHaveTheOperationalOrdersBoard() {
        createStaff(KITCHEN, KITCHEN_PASSWORD, "KITCHEN_STAFF");
        ApiClient kitchen = loggedInStaff(KITCHEN, KITCHEN_PASSWORD);

        assertThat(permissions(kitchen))
                .containsExactlyInAnyOrder("orders.view", "orders.accept", "orders.prepare", "orders.hand_over");
        assertThat(permissions(kitchen)).doesNotContain("orders.reject", "menu.toggle_availability", "payments.refund",
                "payments.view", "customers.view", "staff.view", "settings.view");

        assertThat(kitchen.get("/api/v1/admin/staff").status()).isEqualTo(403);
        assertThat(kitchen.post("/api/v1/admin/staff", NEW_STAFF.formatted("y@caffino.test")).status()).isEqualTo(403);
        assertThat(kitchen.get("/api/v1/customers/me").status()).isEqualTo(403); // not a customer account
    }

    @Test
    void protectedEndpointsRequireTheRightKindOfAccount() {
        ApiClient anonymous = client();
        assertThat(anonymous.get("/api/v1/auth/customer/me").errorCode()).isEqualTo("UNAUTHENTICATED");
        assertThat(anonymous.get("/api/v1/auth/staff/me").status()).isEqualTo(401);
        assertThat(anonymous.get("/api/v1/admin/staff").status()).isEqualTo(401);
        assertThat(anonymous.get("/api/v1/customers/me/addresses").status()).isEqualTo(401);
        assertThat(anonymous.get("/api/v1/some/unknown/endpoint").status()).isEqualTo(401);

        ApiClient customer = loggedInCustomer("9876543210");
        assertThat(customer.get("/api/v1/admin/staff").errorCode()).isEqualTo("FORBIDDEN");
        assertThat(customer.get("/api/v1/auth/staff/me").status()).isEqualTo(403);

        assertThat(client().get("/api/v1/public/status").status()).isEqualTo(200);
    }

    @Test
    void roleChangesTakeEffectImmediatelyBecauseSessionsAreRevoked() {
        createStaff(OWNER, OWNER_PASSWORD, "OWNER");
        UUID managerId = createStaff(MANAGER, MANAGER_PASSWORD, "MANAGER");
        ApiClient owner = loggedInStaff(OWNER, OWNER_PASSWORD);
        ApiClient manager = loggedInStaff(MANAGER, MANAGER_PASSWORD);
        assertThat(manager.get("/api/v1/admin/staff").status()).isEqualTo(200);

        owner.patch("/api/v1/admin/staff/" + managerId + "/roles", "{\"roles\":[\"KITCHEN_STAFF\"]}");
        assertThat(manager.get("/api/v1/admin/staff").errorCode()).isEqualTo("SESSION_EXPIRED");

        ApiClient relogged = loggedInStaff(MANAGER, MANAGER_PASSWORD);
        assertThat(relogged.get("/api/v1/admin/staff").status()).isEqualTo(403);
    }

    @Test
    void deactivationEndsSessionsAndTheLastOwnerIsProtected() {
        UUID ownerId = createStaff(OWNER, OWNER_PASSWORD, "OWNER");
        UUID managerId = createStaff(MANAGER, MANAGER_PASSWORD, "MANAGER");
        ApiClient owner = loggedInStaff(OWNER, OWNER_PASSWORD);
        ApiClient manager = loggedInStaff(MANAGER, MANAGER_PASSWORD);

        owner.patch("/api/v1/admin/staff/" + managerId, "{\"active\":false}");
        assertThat(manager.get("/api/v1/auth/staff/me").status()).isEqualTo(401);

        assertThat(owner.patch("/api/v1/admin/staff/" + ownerId, "{\"active\":false}").errorCode()).isEqualTo("CANNOT_DEACTIVATE_SELF");
        assertThat(owner.patch("/api/v1/admin/staff/" + ownerId + "/roles", "{\"roles\":[\"MANAGER\"]}").errorCode())
                .isEqualTo("CANNOT_REMOVE_OWN_OWNER_ROLE");
        assertThat(owner.post("/api/v1/admin/staff", """
                {"email":"c@caffino.test","displayName":"C","roles":["CUSTOMER"],"temporaryPassword":"Temp-pass-2026x"}""")
                .errorCode()).isEqualTo("INVALID_ROLE");
        assertThat(owner.post("/api/v1/admin/staff", NEW_STAFF.formatted(OWNER)).errorCode()).isEqualTo("EMAIL_IN_USE");
        assertThat(owner.post("/api/v1/admin/staff", """
                {"email":"w@caffino.test","displayName":"W","roles":["MANAGER"],"temporaryPassword":"password1234"}""")
                .errorCode()).isEqualTo("WEAK_PASSWORD");
    }
}
