package in.caffinogrand.api.audit.domain;

import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.persistence.AppendOnlyEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.UUID;

/**
 * Append-only audit trail of admin and staff actions. A database trigger rejects UPDATE and DELETE.
 * Never put OTPs, passwords, tokens or card data in beforeState / afterState.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Immutable
@Table(name = "audit_logs")
public class AuditLog extends AppendOnlyEntity {

    @Enumerated(EnumType.STRING)
    @Column(name = "actor_type", nullable = false, length = 20, updatable = false)
    private ActorType actorType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "actor_user_id", updatable = false)
    private User actor;

    /** e.g. "order.reject", "menu_item.price_change", "staff.role_grant". */
    @Column(name = "action", nullable = false, length = 100, updatable = false)
    private String action;

    @Column(name = "entity_type", nullable = false, length = 60, updatable = false)
    private String entityType;

    @Column(name = "entity_id", updatable = false)
    private UUID entityId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "before_state", updatable = false)
    private String beforeState;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "after_state", updatable = false)
    private String afterState;

    @Column(name = "ip_address", length = 45, updatable = false)
    private String ipAddress;

    @Column(name = "user_agent", length = 500, updatable = false)
    private String userAgent;

    @Column(name = "request_id", length = 64, updatable = false)
    private String requestId;
}
