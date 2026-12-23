package in.caffinogrand.api.auth.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.common.config.AuthProperties;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.common.security.RequestContext;
import in.caffinogrand.api.common.security.SessionManager;
import in.caffinogrand.api.staff.domain.Staff;
import in.caffinogrand.api.staff.repository.StaffRepository;
import in.caffinogrand.api.users.domain.Role;
import in.caffinogrand.api.users.domain.User;
import in.caffinogrand.api.users.domain.UserStatus;
import in.caffinogrand.api.users.domain.UserType;
import in.caffinogrand.api.users.repository.RoleRepository;
import in.caffinogrand.api.users.repository.UserRepository;
import in.caffinogrand.api.users.repository.UserRoleRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Staff login (email + password) with lockout: after {@code maxFailedAttempts} wrong passwords the
 * account is locked for {@code duration}. Unknown emails, wrong passwords and locked accounts all
 * return the same INVALID_CREDENTIALS response and take the same BCrypt time, so the endpoint
 * cannot be used to discover accounts.
 */
@Service
public class StaffAuthService {

    static final Set<String> STAFF_ROLES = Set.of(Role.OWNER, Role.MANAGER, Role.KITCHEN_STAFF);

    private final UserRepository users;
    private final StaffRepository staff;
    private final UserRoleRepository userRoles;
    private final RoleRepository roles;
    private final PasswordEncoder encoder;
    private final PasswordPolicy policy;
    private final RateLimiter rateLimiter;
    private final SessionManager sessions;
    private final AuditService audit;
    private final AuthProperties props;
    private final Clock clock;
    private final String dummyHash;

    public StaffAuthService(UserRepository users, StaffRepository staff, UserRoleRepository userRoles,
                            RoleRepository roles, PasswordEncoder encoder, PasswordPolicy policy,
                            RateLimiter rateLimiter, SessionManager sessions, AuditService audit,
                            AuthProperties props, Clock clock) {
        this.users = users;
        this.staff = staff;
        this.userRoles = userRoles;
        this.roles = roles;
        this.encoder = encoder;
        this.policy = policy;
        this.rateLimiter = rateLimiter;
        this.sessions = sessions;
        this.audit = audit;
        this.props = props;
        this.clock = clock;
        this.dummyHash = encoder.encode(UUID.randomUUID().toString());
    }

    @Transactional(noRollbackFor = AuthFailureException.class)
    public AuthPrincipal login(String email, String password) {
        var limits = props.rateLimits();
        rateLimiter.consume("staff-login-ip", RequestContext.clientIp(), limits.staffLoginPerIp(), limits.window());
        rateLimiter.consume("staff-login-account", email.toLowerCase(Locale.ROOT), limits.staffLoginPerAccount(), limits.window());

        User found = users.findByEmail(email).filter(u -> u.getUserType() == UserType.STAFF).orElse(null);
        if (found == null) {
            encoder.matches(password, dummyHash); // equalise timing
            failed(null, email, "UNKNOWN_ACCOUNT");
            throw AuthFailureException.invalidCredentials();
        }
        User user = users.findByIdForUpdate(found.getId()).orElseThrow();
        Instant now = clock.instant();

        if (user.getLockedUntil() != null && now.isBefore(user.getLockedUntil())) {
            encoder.matches(password, dummyHash);
            failed(user.getId(), email, "LOCKED");
            throw AuthFailureException.invalidCredentials();
        }

        boolean passwordOk = user.getPasswordHash() != null && encoder.matches(password, user.getPasswordHash());
        if (!passwordOk) {
            registerFailure(user, now);
            throw AuthFailureException.invalidCredentials();
        }

        Staff profile = staff.findByUserId(user.getId()).orElse(null);
        List<String> roleCodes = userRoles.findRoleCodes(user.getId()).stream().filter(STAFF_ROLES::contains).toList();
        if (user.getStatus() != UserStatus.ACTIVE || profile == null || !profile.isActive() || roleCodes.isEmpty()) {
            failed(user.getId(), email, "ACCOUNT_INACTIVE");
            throw AuthFailureException.accountDisabled();
        }

        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        user.setLastLoginAt(now);
        if (encoder.upgradeEncoding(user.getPasswordHash())) {
            user.setPasswordHash(encoder.encode(password));
        }

        AuthPrincipal principal = new AuthPrincipal(user.getId(), UserType.STAFF, profile.getId(),
                profile.getDisplayName(), user.getEmail(), roleCodes, roles.findPermissionCodesForUser(user.getId()));
        UUID userId = user.getId();
        UUID staffId = profile.getId();
        AfterCommit.run(() -> audit.record(AuditEvent.of(AuditActions.STAFF_LOGIN, ActorType.STAFF, userId, "staff",
                staffId, Map.of("roles", roleCodes))));
        return principal;
    }

    private void registerFailure(User user, Instant now) {
        var lockout = props.lockout();
        int failures = user.getFailedLoginCount() + 1;
        if (failures >= lockout.maxFailedAttempts()) {
            Instant until = now.plus(lockout.duration());
            user.setFailedLoginCount(0);
            user.setLockedUntil(until);
            UUID userId = user.getId();
            failed(userId, user.getEmail(), "WRONG_PASSWORD");
            audit.record(AuditEvent.of(AuditActions.STAFF_ACCOUNT_LOCKED, ActorType.SYSTEM, null, "user", userId,
                    Map.of("lockedUntil", until.toString(), "failedAttempts", failures)));
            AfterCommit.run(() -> sessions.revokeAll(userId));
        } else {
            user.setFailedLoginCount(failures);
            failed(user.getId(), user.getEmail(), "WRONG_PASSWORD");
        }
    }

    private void failed(UUID userId, String email, String reason) {
        audit.record(AuditEvent.of(AuditActions.STAFF_LOGIN_FAILED, ActorType.STAFF, null, "user", userId,
                Map.of("email", email.toLowerCase(Locale.ROOT), "reason", reason)));
    }

    /** Changes the caller's own password and revokes all of their sessions (they log in again). */
    @Transactional
    public void changeOwnPassword(AuthPrincipal principal, String currentPassword, String newPassword) {
        User user = users.findByIdForUpdate(principal.userId()).orElseThrow();
        if (user.getPasswordHash() == null || !encoder.matches(currentPassword, user.getPasswordHash())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "CURRENT_PASSWORD_INCORRECT", "Your current password is incorrect.");
        }
        if (encoder.matches(newPassword, user.getPasswordHash())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "PASSWORD_UNCHANGED", "Choose a password different from the current one.");
        }
        policy.validate(newPassword, user.getEmail());
        user.setPasswordHash(encoder.encode(newPassword));
        user.setPasswordChangedAt(clock.instant());
        UUID userId = user.getId();
        // After commit: the audit row references the user that this transaction has locked FOR UPDATE.
        AfterCommit.run(() -> {
            audit.record(AuditEvent.of(AuditActions.STAFF_PASSWORD_CHANGED, ActorType.STAFF, userId, "user", userId, null));
            sessions.revokeAll(userId);
        });
    }

    public void recordLogout(AuthPrincipal principal) {
        audit.record(AuditEvent.of(AuditActions.STAFF_LOGOUT, ActorType.STAFF, principal.userId(), "staff",
                principal.profileId(), null));
    }
}
