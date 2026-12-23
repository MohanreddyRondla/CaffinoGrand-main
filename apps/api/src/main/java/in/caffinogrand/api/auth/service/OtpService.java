package in.caffinogrand.api.auth.service;

import in.caffinogrand.api.auth.domain.VerificationChannel;
import in.caffinogrand.api.auth.domain.VerificationCode;
import in.caffinogrand.api.auth.domain.VerificationPurpose;
import in.caffinogrand.api.auth.repository.VerificationCodeRepository;
import in.caffinogrand.api.common.config.AuthProperties;
import in.caffinogrand.api.common.config.SmsProperties;
import in.caffinogrand.api.common.security.RateLimitedException;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.common.security.RequestContext;
import in.caffinogrand.api.notifications.sms.SmsMessage;
import in.caffinogrand.api.notifications.sms.SmsProvider;
import in.caffinogrand.api.notifications.sms.SmsTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

/**
 * Issues and verifies one-time passwords for a mobile number.
 *
 * <p>Limits: per-IP request and verify limits (Redis); per-phone resend cooldown and hourly cap
 * (database, serialised by an advisory lock on the phone); per-code attempt limit; expiry.
 * A code can be used once: success sets consumed_at, and only unconsumed, uninvalidated codes are
 * ever looked up, so replay fails.
 */
@Service
public class OtpService {

    private static final VerificationPurpose PURPOSE = VerificationPurpose.LOGIN;

    private final VerificationCodeRepository codes;
    private final OtpCodes otpCodes;
    private final SmsProvider sms;
    private final SmsProperties smsProps;
    private final AuthProperties.Otp otp;
    private final AuthProperties.RateLimits limits;
    private final RateLimiter rateLimiter;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public OtpService(VerificationCodeRepository codes, OtpCodes otpCodes, SmsProvider sms, SmsProperties smsProps,
                      AuthProperties props, RateLimiter rateLimiter, JdbcTemplate jdbc, Clock clock) {
        this.codes = codes;
        this.otpCodes = otpCodes;
        this.sms = sms;
        this.smsProps = smsProps;
        this.otp = props.otp();
        this.limits = props.rateLimits();
        this.rateLimiter = rateLimiter;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public record OtpIssued(String phoneE164, long expiresInSeconds, long resendAfterSeconds) {
    }

    /**
     * Sends a new login OTP. The response is identical whether or not the number has an account.
     * If the SMS cannot be sent, the transaction rolls back so the cooldown is not consumed.
     */
    @Transactional
    public OtpIssued requestLoginOtp(String phoneE164) {
        rateLimiter.consume("otp-request-ip", RequestContext.clientIp(), limits.otpRequestPerIp(), limits.window());
        lockPhone(phoneE164);

        Instant now = clock.instant();
        codes.findFirstByPhoneE164AndPurposeOrderByExpiresAtDesc(phoneE164, PURPOSE).ifPresent(last -> {
            Instant issuedAt = last.getExpiresAt().minus(otp.ttl());
            Instant nextAllowed = issuedAt.plus(otp.resendCooldown());
            if (now.isBefore(nextAllowed)) {
                long wait = Math.max(1, Duration.between(now, nextAllowed).toSeconds());
                throw new RateLimitedException(wait, "OTP_RESEND_TOO_SOON",
                        "Please wait " + wait + " seconds before requesting another code.");
            }
        });
        long sentLastHour = codes.countByPhoneE164AndPurposeAndExpiresAtAfter(
                phoneE164, PURPOSE, now.minus(Duration.ofHours(1)).plus(otp.ttl()));
        if (sentLastHour >= otp.maxSendsPerPhonePerHour()) {
            throw new RateLimitedException(3600, "OTP_LIMIT_REACHED",
                    "Too many codes requested for this number. Please try again later.");
        }

        codes.invalidateActive(phoneE164, PURPOSE, now);
        String code = otpCodes.generate();
        VerificationCode vc = new VerificationCode();
        vc.setPhoneE164(phoneE164);
        vc.setPurpose(PURPOSE);
        vc.setChannel(VerificationChannel.SMS);
        vc.setCodeHash(otpCodes.hash(phoneE164, PURPOSE, code));
        vc.setExpiresAt(now.plus(otp.ttl()));
        vc.setMaxAttempts(otp.maxAttempts());
        vc.setRequestIp(RequestContext.clientIp());
        codes.save(vc);

        sms.send(loginOtpMessage(phoneE164, code));
        return new OtpIssued(phoneE164, otp.ttl().toSeconds(), otp.resendCooldown().toSeconds());
    }

    /**
     * Checks a code. Failures are committed (attempt count, invalidation) because the caller's
     * transaction does not roll back for {@link AuthFailureException}.
     */
    @Transactional(noRollbackFor = AuthFailureException.class)
    public void verifyLoginOtp(String phoneE164, String code) {
        rateLimiter.consume("otp-verify-ip", RequestContext.clientIp(), limits.otpVerifyPerIp(), limits.window());
        Instant now = clock.instant();

        VerificationCode vc = codes.findActiveForUpdate(phoneE164, PURPOSE)
                .orElseThrow(AuthFailureException::otpInvalid);
        if (!now.isBefore(vc.getExpiresAt())) {
            vc.setInvalidatedAt(now);
            throw AuthFailureException.otpExpired();
        }
        if (vc.getAttemptCount() >= vc.getMaxAttempts()) {
            vc.setInvalidatedAt(now);
            throw AuthFailureException.otpAttemptsExceeded();
        }
        if (code == null || !otpCodes.matches(vc.getCodeHash(), phoneE164, PURPOSE, code)) {
            vc.setAttemptCount(vc.getAttemptCount() + 1);
            if (vc.getAttemptCount() >= vc.getMaxAttempts()) {
                vc.setInvalidatedAt(now);
                throw AuthFailureException.otpAttemptsExceeded();
            }
            throw AuthFailureException.otpInvalid();
        }
        vc.setConsumedAt(now); // single use: replay finds no active code
    }

    private SmsMessage loginOtpMessage(String phoneE164, String code) {
        String minutes = String.valueOf(Math.max(1, otp.ttl().toMinutes()));
        String text = smsProps.loginOtp().text().replace("{#otp#}", code).replace("{#minutes#}", minutes);
        return new SmsMessage(phoneE164, SmsTemplate.LOGIN_OTP, smsProps.loginOtp().dltTemplateId(), text,
                Map.of("otp", code, "minutes", minutes));
    }

    /** Serialises OTP issuance per phone so concurrent requests cannot bypass the cooldown. */
    private void lockPhone(String phoneE164) {
        jdbc.query("select pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> null, "otp:" + phoneE164);
    }
}
