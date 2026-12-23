package in.caffinogrand.api.users.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;

/** OWNER, MANAGER, KITCHEN_STAFF and CUSTOMER are seeded by migration V9. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "roles")
public class Role extends BaseEntity {

    public static final String OWNER = "OWNER";
    public static final String MANAGER = "MANAGER";
    public static final String KITCHEN_STAFF = "KITCHEN_STAFF";
    public static final String CUSTOMER = "CUSTOMER";

    @Column(name = "code", nullable = false, length = 50, unique = true)
    private String code;

    @Column(name = "name", nullable = false, length = 100)
    private String name;

    @Column(name = "description", length = 500)
    private String description;

    @Column(name = "system_role", nullable = false)
    private boolean systemRole;

    @OneToMany(mappedBy = "role", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<RolePermission> permissions = new ArrayList<>();
}
