package in.caffinogrand.api.auth.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.PhoneNumbers;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.customers.repository.CustomerRepository;
import in.caffinogrand.api.users.domain.Role;
import in.caffinogrand.api.users.domain.User;
import in.caffinogrand.api.users.domain.UserStatus;
import in.caffinogrand.api.users.domain.UserType;
import in.caffinogrand.api.users.repository.RoleRepository;
import in.caffinogrand.api.users.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Customer login with mobile OTP. Registration is implicit: the first successful verification
 * creates the account, so neither step reveals whether a number is already registered.
 */
@Service
public class CustomerAuthService {

    private final OtpService otpService;
    private final UserRepository users;
    private final CustomerRepository customers;
    private final RoleRepository roles;
    private final AuditService audit;
    private final Clock clock;

    public CustomerAuthService(OtpService otpService, UserRepository users, CustomerRepository customers,
                               RoleRepository roles, AuditService audit, Clock clock) {
        this.otpService = otpService;
        this.users = users;
        this.customers = customers;
        this.roles = roles;
        this.audit = audit;
        this.clock = clock;
    }

    public record CustomerLogin(AuthPrincipal principal, Customer customer, boolean newCustomer) {
    }

    public OtpService.OtpIssued requestOtp(String rawPhone) {
        return otpService.requestLoginOtp(PhoneNumbers.normalizeIndianMobile(rawPhone));
    }

    @Transactional(noRollbackFor = AuthFailureException.class)
    public CustomerLogin verifyOtp(String rawPhone, String code) {
        String phone = PhoneNumbers.normalizeIndianMobile(rawPhone);
        try {
            otpService.verifyLoginOtp(phone, code);
        } catch (AuthFailureException e) {
            audit.record(AuditEvent.of(AuditActions.CUSTOMER_LOGIN_FAILED, ActorType.CUSTOMER, null, "phone", null,
                    Map.of("phone", PhoneNumbers.mask(phone), "reason", e.getCode())));
            throw e;
        }

        Instant now = clock.instant();
        boolean created = false;
        User user = users.findByPhoneE164(phone).orElse(null);
        if (user == null) {
            user = User.customer(phone);
            user.setPhoneVerifiedAt(now);
            user.grant(roles.findByCode(Role.CUSTOMER).orElseThrow(), null);
            users.save(user);
            customers.save(new Customer(user));
            created = true;
        } else if (user.getUserType() != UserType.CUSTOMER) {
            failed(phone, "NOT_A_CUSTOMER_ACCOUNT");
            throw AuthFailureException.notEligible();
        } else if (user.getStatus() != UserStatus.ACTIVE || user.getDeletedAt() != null) {
            failed(phone, "ACCOUNT_DISABLED");
            throw AuthFailureException.accountDisabled();
        }
        user.setLastLoginAt(now);
        if (user.getPhoneVerifiedAt() == null) {
            user.setPhoneVerifiedAt(now);
        }
        Customer customer = customers.findByUserId(user.getId()).orElseGet(() -> null);
        if (customer == null) {
            customer = customers.save(new Customer(users.getReferenceById(user.getId())));
        }

        AuthPrincipal principal = principalFor(user, customer);
        boolean isNew = created;
        var userId = user.getId();
        var customerId = customer.getId();
        AfterCommit.run(() -> {
            if (isNew) {
                audit.record(AuditEvent.of(AuditActions.CUSTOMER_REGISTERED, ActorType.CUSTOMER, userId, "customer",
                        customerId, Map.of("phone", PhoneNumbers.mask(phone))));
            }
            audit.record(AuditEvent.of(AuditActions.CUSTOMER_LOGIN, ActorType.CUSTOMER, userId, "customer",
                    customerId, Map.of("phone", PhoneNumbers.mask(phone))));
        });
        return new CustomerLogin(principal, customer, created);
    }

    private void failed(String phone, String reason) {
        audit.record(AuditEvent.of(AuditActions.CUSTOMER_LOGIN_FAILED, ActorType.CUSTOMER, null, "phone", null,
                Map.of("phone", PhoneNumbers.mask(phone), "reason", reason)));
    }

    private AuthPrincipal principalFor(User user, Customer customer) {
        String name = customer.getFullName() != null ? customer.getFullName() : "Guest";
        return new AuthPrincipal(user.getId(), UserType.CUSTOMER, customer.getId(), name,
                PhoneNumbers.mask(user.getPhoneE164()), List.of(Role.CUSTOMER), roles.findPermissionCodes(Role.CUSTOMER));
    }

    public void recordLogout(AuthPrincipal principal) {
        audit.record(AuditEvent.of(AuditActions.CUSTOMER_LOGOUT, ActorType.CUSTOMER, principal.userId(), "customer",
                principal.profileId(), null));
    }
}
