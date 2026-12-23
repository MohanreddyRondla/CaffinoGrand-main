package in.caffinogrand.api.common.config;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

/**
 * Authentication settings ({@code caffino.auth.*}). Defaults are conservative engineering values,
 * not business policy; every value can be overridden through environment variables.
 */
@Validated
@ConfigurationProperties(prefix = "caffino.auth")
public record AuthProperties(
        @Valid @DefaultValue Otp otp,
        @Valid @DefaultValue CustomerSession customerSession,
        @Valid @DefaultValue StaffSession staffSession,
        @Valid @DefaultValue Lockout lockout,
        @Valid @DefaultValue Password password,
        @Valid @DefaultValue RateLimits rateLimits) {

    /**
     * @param hmacSecret server-side secret used to hash OTPs (HMAC-SHA256). Required, at least 32 characters.
     */
    public record Otp(
            @DefaultValue("6") @Min(6) @Max(8) int length,
            @DefaultValue("PT5M") Duration ttl,
            @DefaultValue("5") @Min(1) int maxAttempts,
            @DefaultValue("PT60S") Duration resendCooldown,
            @DefaultValue("5") @Min(1) int maxSendsPerPhonePerHour,
            @NotBlank @Size(min = 32, message = "OTP_HMAC_SECRET must be at least 32 characters") String hmacSecret) {
    }

    /** Common view of the two session policies. */
    public interface Session {
        /** Session ends after this long without a request. */
        Duration idleTimeout();

        /** Session ends this long after login, however active it is. */
        Duration absoluteTimeout();
    }

    public record CustomerSession(
            @DefaultValue("P7D") Duration idleTimeout,
            @DefaultValue("P30D") Duration absoluteTimeout) implements Session {
    }

    public record StaffSession(
            @DefaultValue("PT8H") Duration idleTimeout,
            @DefaultValue("PT12H") Duration absoluteTimeout) implements Session {
    }

    public record Lockout(
            @DefaultValue("5") @Min(1) int maxFailedAttempts,
            @DefaultValue("PT15M") Duration duration) {
    }

    /** BCrypt only uses the first 72 bytes, so the maximum stays well below that. */
    public record Password(
            @DefaultValue("12") @Min(8) int minLength,
            @DefaultValue("64") @Max(64) int maxLength) {
    }

    /** Maximum requests per {@code window}, counted in Redis. */
    public record RateLimits(
            @DefaultValue("PT15M") Duration window,
            @DefaultValue("10") @Min(1) int otpRequestPerIp,
            @DefaultValue("30") @Min(1) int otpVerifyPerIp,
            @DefaultValue("20") @Min(1) int staffLoginPerIp,
            @DefaultValue("10") @Min(1) int staffLoginPerAccount) {
    }
}
