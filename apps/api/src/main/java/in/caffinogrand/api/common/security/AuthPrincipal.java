package in.caffinogrand.api.common.security;

import in.caffinogrand.api.users.domain.UserType;

import java.io.Serial;
import java.io.Serializable;
import java.util.List;
import java.util.UUID;

/**
 * The logged-in user, stored in the server-side session (Redis). Roles and permissions are loaded
 * at login; any change to them (or deactivation, lockout, password change) revokes the user's
 * sessions, so this snapshot is never stale for long.
 *
 * @param profileId   customers.id for customers, staff.id for staff
 * @param loginId     masked phone for customers, email for staff (for display only)
 * @param roles       role codes, e.g. OWNER
 * @param permissions permission codes, e.g. orders.accept
 */
public record AuthPrincipal(
        UUID userId,
        UserType userType,
        UUID profileId,
        String displayName,
        String loginId,
        List<String> roles,
        List<String> permissions) implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    public boolean isCustomer() {
        return userType == UserType.CUSTOMER;
    }

    public boolean isStaff() {
        return userType == UserType.STAFF;
    }

    public boolean hasPermission(String permission) {
        return permissions.contains(permission);
    }
}
