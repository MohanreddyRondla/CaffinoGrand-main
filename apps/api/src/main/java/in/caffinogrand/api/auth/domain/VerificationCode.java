package in.caffinogrand.api.auth.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * One-time password sent to a mobile number. Only an HMAC-SHA256 hex digest of the code is stored,
 * never the code. The database allows one live code per phone and purpose, and caps attempts
 * at max_attempts.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "verification_codes")
public class VerificationCode extends BaseEntity {

    @Column(name = "phone_e164", nullable = false, length = 16, updatable = false)
    private String phoneE164;

    @Enumerated(EnumType.STRING)
    @Column(name = "purpose", nullable = false, length = 20, updatable = false)
    private VerificationPurpose purpose;

    @Enumerated(EnumType.STRING)
    @Column(name = "channel", nullable = false, length = 20, updatable = false)
    private VerificationChannel channel;

    @Column(name = "code_hash", nullable = false, length = 128, updatable = false)
    private String codeHash;

    @Column(name = "expires_at", nullable = false, updatable = false)
    private Instant expiresAt;

    @Column(name = "attempt_count", nullable = false)
    private int attemptCount;

    @Column(name = "max_attempts", nullable = false, updatable = false)
    private int maxAttempts;

    @Column(name = "consumed_at")
    private Instant consumedAt;

    @Column(name = "invalidated_at")
    private Instant invalidatedAt;

    @Column(name = "request_ip", length = 45, updatable = false)
    private String requestIp;

    public boolean isUsable(Instant now) {
        return consumedAt == null && invalidatedAt == null && now.isBefore(expiresAt) && attemptCount < maxAttempts;
    }
}
