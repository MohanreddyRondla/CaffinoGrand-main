package in.caffinogrand.api.users.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Login identity. Customers: verified mobile number (OTP). Staff: email and password hash.
 * The hash must carry an encoder prefix such as {bcrypt}; the database rejects anything else.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "users")
public class User extends BaseEntity {

    @Enumerated(EnumType.STRING)
    @Column(name = "user_type", nullable = false, length = 20)
    private UserType userType;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private UserStatus status = UserStatus.ACTIVE;

    @Column(name = "phone_e164", length = 16)
    private String phoneE164;

    @Column(name = "phone_verified_at")
    private Instant phoneVerifiedAt;

    @Column(name = "email", columnDefinition = "citext")
    private String email;

    @Column(name = "email_verified_at")
    private Instant emailVerifiedAt;

    @Column(name = "password_hash")
    private String passwordHash;

    @Column(name = "password_changed_at")
    private Instant passwordChangedAt;

    @Column(name = "failed_login_count", nullable = false)
    private int failedLoginCount;

    @Column(name = "locked_until")
    private Instant lockedUntil;

    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    /** Set when the account is anonymised after a customer data-deletion request. */
    @Column(name = "deleted_at")
    private Instant deletedAt;

    @OneToMany(mappedBy = "user", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<UserRole> roles = new ArrayList<>();

    public static User customer(String phoneE164) {
        User u = new User();
        u.userType = UserType.CUSTOMER;
        u.phoneE164 = phoneE164;
        return u;
    }

    public static User staff(String email) {
        User u = new User();
        u.userType = UserType.STAFF;
        u.email = email;
        return u;
    }

    public UserRole grant(Role role, User assignedBy) {
        UserRole userRole = new UserRole(this, role, assignedBy);
        roles.add(userRole);
        return userRole;
    }
}
