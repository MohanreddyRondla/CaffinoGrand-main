package in.caffinogrand.api.staff.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.auth.service.PasswordPolicy;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.SessionManager;
import in.caffinogrand.api.staff.domain.Staff;
import in.caffinogrand.api.staff.repository.StaffRepository;
import in.caffinogrand.api.staff.web.StaffDtos.*;
import in.caffinogrand.api.users.domain.Role;
import in.caffinogrand.api.users.domain.User;
import in.caffinogrand.api.users.domain.UserRole;
import in.caffinogrand.api.users.domain.UserStatus;
import in.caffinogrand.api.users.repository.RoleRepository;
import in.caffinogrand.api.users.repository.UserRepository;
import in.caffinogrand.api.users.repository.UserRoleRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;

/**
 * Staff account administration (Owner only for changes). Guard rails:
 * <ul>
 *   <li>there is always at least one active Owner;</li>
 *   <li>an Owner cannot deactivate themselves or remove their own Owner role;</li>
 *   <li>only staff roles (OWNER, MANAGER, KITCHEN_STAFF) can be assigned.</li>
 * </ul>
 * Deactivation, role changes and password resets revoke the target's sessions immediately.
 * All changes are audited.
 */
@Service
public class StaffAdminService {

    private static final Set<String> STAFF_ROLES = Set.of(Role.OWNER, Role.MANAGER, Role.KITCHEN_STAFF);

    private final StaffRepository staffRepo;
    private final UserRepository users;
    private final UserRoleRepository userRoles;
    private final RoleRepository roles;
    private final PasswordEncoder encoder;
    private final PasswordPolicy policy;
    private final SessionManager sessions;
    private final AuditService audit;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public StaffAdminService(StaffRepository staffRepo, UserRepository users, UserRoleRepository userRoles,
                             RoleRepository roles, PasswordEncoder encoder, PasswordPolicy policy,
                             SessionManager sessions, AuditService audit, JdbcTemplate jdbc, Clock clock) {
        this.staffRepo = staffRepo;
        this.users = users;
        this.userRoles = userRoles;
        this.roles = roles;
        this.encoder = encoder;
        this.policy = policy;
        this.sessions = sessions;
        this.audit = audit;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<StaffResponse> list() {
        return staffRepo.findAll().stream()
                .sorted(Comparator.comparing(Staff::getDisplayName, String.CASE_INSENSITIVE_ORDER))
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public StaffResponse get(UUID staffId) {
        return toResponse(load(staffId));
    }

    @Transactional
    public StaffResponse create(AuthPrincipal actor, CreateStaffRequest req) {
        Set<String> roleCodes = validateRoles(req.roles());
        String email = req.email().trim();
        if (users.findByEmail(email).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_IN_USE", "A user with this email already exists.");
        }
        policy.validate(req.temporaryPassword(), email);

        User user = User.staff(email);
        user.setPasswordHash(encoder.encode(req.temporaryPassword()));
        user.setPasswordChangedAt(clock.instant());
        User assignedBy = users.getReferenceById(actor.userId());
        roleCodes.forEach(code -> user.grant(roles.findByCode(code).orElseThrow(), assignedBy));
        users.save(user);

        Staff staff = new Staff(user, req.displayName().trim());
        staff.setJobTitle(req.jobTitle());
        staff.setEmployeeCode(blankToNull(req.employeeCode()));
        staffRepo.save(staff);

        UUID staffId = staff.getId();
        afterCommitAudit(actor, AuditActions.STAFF_CREATED, staffId, null,
                Map.of("email", email.toLowerCase(Locale.ROOT), "roles", sorted(roleCodes)));
        return toResponse(staff);
    }

    @Transactional
    public StaffResponse update(AuthPrincipal actor, UUID staffId, UpdateStaffRequest req) {
        lockAdministration();
        Staff staff = load(staffId);
        User user = staff.getUser();
        Map<String, Object> before = snapshot(staff);

        if (req.displayName() != null) staff.setDisplayName(req.displayName().trim());
        if (req.jobTitle() != null) staff.setJobTitle(blankToNull(req.jobTitle()));
        if (req.employeeCode() != null) staff.setEmployeeCode(blankToNull(req.employeeCode()));

        if (req.active() != null && req.active() != staff.isActive()) {
            if (!req.active()) {
                if (user.getId().equals(actor.userId())) {
                    throw conflict("CANNOT_DEACTIVATE_SELF", "You cannot deactivate your own account.");
                }
                ensureAnotherActiveOwnerRemains(user.getId());
                staff.setActive(false);
                user.setStatus(UserStatus.DISABLED);
                afterCommitAudit(actor, AuditActions.STAFF_DEACTIVATED, staffId, null, null);
                revokeAfterCommit(user.getId());
            } else {
                staff.setActive(true);
                user.setStatus(UserStatus.ACTIVE);
                afterCommitAudit(actor, AuditActions.STAFF_ACTIVATED, staffId, null, null);
            }
        }
        if (Boolean.TRUE.equals(req.unlock()) && user.getLockedUntil() != null) {
            user.setLockedUntil(null);
            user.setFailedLoginCount(0);
            afterCommitAudit(actor, AuditActions.STAFF_UNLOCKED, staffId, null, null);
        }
        Map<String, Object> after = snapshot(staff);
        if (!before.equals(after)) {
            afterCommitAudit(actor, AuditActions.STAFF_UPDATED, staffId, before, after);
        }
        return toResponse(staff);
    }

    @Transactional
    public StaffResponse replaceRoles(AuthPrincipal actor, UUID staffId, UpdateRolesRequest req) {
        lockAdministration();
        Set<String> wanted = validateRoles(req.roles());
        Staff staff = load(staffId);
        User user = staff.getUser();
        Set<String> current = new TreeSet<>(userRoles.findRoleCodes(user.getId()));
        current.retainAll(STAFF_ROLES);

        if (current.contains(Role.OWNER) && !wanted.contains(Role.OWNER)) {
            if (user.getId().equals(actor.userId())) {
                throw conflict("CANNOT_REMOVE_OWN_OWNER_ROLE", "You cannot remove your own Owner role.");
            }
            ensureAnotherActiveOwnerRemains(user.getId());
        }
        if (current.equals(wanted)) {
            return toResponse(staff);
        }
        user.getRoles().removeIf(ur -> STAFF_ROLES.contains(ur.getRole().getCode()) && !wanted.contains(ur.getRole().getCode()));
        User assignedBy = users.getReferenceById(actor.userId());
        wanted.stream().filter(code -> !current.contains(code))
                .forEach(code -> user.grant(roles.findByCode(code).orElseThrow(), assignedBy));

        afterCommitAudit(actor, AuditActions.STAFF_ROLES_CHANGED, staffId,
                Map.of("roles", sorted(current)), Map.of("roles", sorted(wanted)));
        revokeAfterCommit(user.getId());
        return toResponse(staff, sorted(wanted));
    }

    @Transactional
    public void resetPassword(AuthPrincipal actor, UUID staffId, ResetPasswordRequest req) {
        Staff staff = load(staffId);
        User user = staff.getUser();
        policy.validate(req.newPassword(), user.getEmail());
        user.setPasswordHash(encoder.encode(req.newPassword()));
        user.setPasswordChangedAt(clock.instant());
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        afterCommitAudit(actor, AuditActions.STAFF_PASSWORD_RESET, staffId, null, null);
        revokeAfterCommit(user.getId());
    }

    // ------------------------------------------------------------------ helpers

    private Staff load(UUID staffId) {
        return staffRepo.findById(staffId).orElseThrow(() -> ApiException.notFound("Staff member"));
    }

    private Set<String> validateRoles(Collection<String> requested) {
        if (requested == null || requested.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "ROLES_REQUIRED", "Assign at least one role.");
        }
        Set<String> codes = new TreeSet<>();
        for (String r : requested) {
            String code = r == null ? "" : r.trim().toUpperCase(Locale.ROOT);
            if (!STAFF_ROLES.contains(code)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ROLE", "Unknown staff role: " + r);
            }
            codes.add(code);
        }
        return codes;
    }

    private void ensureAnotherActiveOwnerRemains(UUID affectedUserId) {
        boolean affectedIsActiveOwner = userRoles.findRoleCodes(affectedUserId).contains(Role.OWNER)
                && staffRepo.findByUserId(affectedUserId).map(Staff::isActive).orElse(false);
        if (affectedIsActiveOwner && userRoles.countActiveOwners() <= 1) {
            throw conflict("LAST_OWNER", "At least one active Owner is required.");
        }
    }

    /** Serialises role and activation changes so two Owners cannot remove each other at once. */
    private void lockAdministration() {
        jdbc.query("select pg_advisory_xact_lock(hashtextextended('staff-administration', 0))", rs -> null);
    }

    private void revokeAfterCommit(UUID userId) {
        AfterCommit.run(() -> sessions.revokeAll(userId));
    }

    /** Audit rows are written after commit, outside the row locks held by this transaction. */
    private void afterCommitAudit(AuthPrincipal actor, String action, UUID staffId, Map<String, ?> before, Map<String, ?> after) {
        AfterCommit.run(() -> audit.record(new AuditEvent(action, ActorType.STAFF, actor.userId(), "staff", staffId, before, after)));
    }

    private Map<String, Object> snapshot(Staff s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("displayName", s.getDisplayName());
        m.put("jobTitle", s.getJobTitle());
        m.put("employeeId", s.getEmployeeCode());
        m.put("active", s.isActive());
        return m;
    }

    private StaffResponse toResponse(Staff s) {
        return toResponse(s, userRoles.findRoleCodes(s.getUser().getId()).stream().filter(STAFF_ROLES::contains).toList());
    }

    private StaffResponse toResponse(Staff s, List<String> roleCodes) {
        User u = s.getUser();
        Instant now = clock.instant();
        boolean locked = u.getLockedUntil() != null && now.isBefore(u.getLockedUntil());
        return new StaffResponse(s.getId(), u.getEmail(), s.getDisplayName(), s.getJobTitle(), s.getEmployeeCode(),
                s.isActive(), locked, roleCodes, u.getLastLoginAt(), s.getCreatedAt());
    }

    private static List<String> sorted(Collection<String> c) {
        return c.stream().sorted().toList();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static ApiException conflict(String code, String message) {
        return new ApiException(HttpStatus.CONFLICT, code, message);
    }
}
