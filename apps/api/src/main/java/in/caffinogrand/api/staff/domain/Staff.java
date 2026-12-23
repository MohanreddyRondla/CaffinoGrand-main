package in.caffinogrand.api.staff.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Staff profile (Owner, Manager, Kitchen staff). Roles are assigned on the {@link User}. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "staff")
public class Staff extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true, updatable = false)
    private User user;

    @Column(name = "display_name", nullable = false, length = 120)
    private String displayName;

    @Column(name = "job_title", length = 80)
    private String jobTitle;

    @Column(name = "employee_code", length = 30, unique = true)
    private String employeeCode;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    public Staff(User user, String displayName) {
        this.user = user;
        this.displayName = displayName;
    }
}
