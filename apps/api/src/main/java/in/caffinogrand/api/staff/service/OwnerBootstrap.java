package in.caffinogrand.api.staff.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.auth.service.PasswordPolicy;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.staff.domain.Staff;
import in.caffinogrand.api.staff.repository.StaffRepository;
import in.caffinogrand.api.users.domain.Role;
import in.caffinogrand.api.users.domain.User;
import in.caffinogrand.api.users.repository.RoleRepository;
import in.caffinogrand.api.users.repository.UserRepository;
import in.caffinogrand.api.users.repository.UserRoleRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.util.Map;

/**
 * One-time creation of the first Owner account. There are no default credentials: the account is
 * only created when the operator supplies BOOTSTRAP_OWNER_EMAIL, BOOTSTRAP_OWNER_PASSWORD and
 * BOOTSTRAP_OWNER_NAME, and only if no active Owner exists yet. Remove the variables afterwards.
 */
@Component
@ConditionalOnProperty(name = "caffino.bootstrap.owner-email")
public class OwnerBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(OwnerBootstrap.class);

    private final String email;
    private final String password;
    private final String name;
    private final UserRepository users;
    private final StaffRepository staff;
    private final RoleRepository roles;
    private final UserRoleRepository userRoles;
    private final PasswordEncoder encoder;
    private final PasswordPolicy policy;
    private final AuditService audit;
    private final TransactionTemplate tx;
    private final Clock clock;

    public OwnerBootstrap(@Value("${caffino.bootstrap.owner-email}") String email,
                          @Value("${caffino.bootstrap.owner-password:}") String password,
                          @Value("${caffino.bootstrap.owner-name:Owner}") String name,
                          UserRepository users, StaffRepository staff, RoleRepository roles,
                          UserRoleRepository userRoles, PasswordEncoder encoder, PasswordPolicy policy,
                          AuditService audit, TransactionTemplate tx, Clock clock) {
        this.email = email.trim();
        this.password = password;
        this.name = name;
        this.users = users;
        this.staff = staff;
        this.roles = roles;
        this.userRoles = userRoles;
        this.encoder = encoder;
        this.policy = policy;
        this.audit = audit;
        this.tx = tx;
        this.clock = clock;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (email.isBlank()) {
            return;
        }
        if (userRoles.countActiveOwners() > 0) {
            log.info("Owner bootstrap skipped: an active Owner already exists. Remove BOOTSTRAP_OWNER_* variables.");
            return;
        }
        if (users.findByEmail(email).isPresent()) {
            throw new IllegalStateException("Owner bootstrap: a user with email " + email + " already exists.");
        }
        policy.validate(password, email);
        var created = tx.execute(status -> {
            User user = User.staff(email);
            user.setPasswordHash(encoder.encode(password));
            user.setPasswordChangedAt(clock.instant());
            user.grant(roles.findByCode(Role.OWNER).orElseThrow(), null);
            users.save(user);
            return staff.save(new Staff(user, name));
        });
        audit.record(AuditEvent.of(AuditActions.OWNER_BOOTSTRAPPED, ActorType.SYSTEM, null, "staff", created.getId(),
                Map.of("email", email.toLowerCase())));
        log.warn("Owner account created for {}. Remove the BOOTSTRAP_OWNER_* variables now.", email);
    }
}
