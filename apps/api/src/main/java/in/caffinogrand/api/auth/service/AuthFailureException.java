package in.caffinogrand.api.auth.service;

import in.caffinogrand.api.common.exception.ApiException;
import org.springframework.http.HttpStatus;

/**
 * An expected authentication failure. Login transactions do NOT roll back for it, so attempt
 * counters, OTP invalidation and lockouts are committed even though the request fails.
 */
public class AuthFailureException extends ApiException {

    public AuthFailureException(HttpStatus status, String code, String message) {
        super(status, code, message);
    }

    public static AuthFailureException otpInvalid() {
        return new AuthFailureException(HttpStatus.BAD_REQUEST, "OTP_INVALID",
                "The code is incorrect or no longer valid. Check the code or request a new one.");
    }

    public static AuthFailureException otpExpired() {
        return new AuthFailureException(HttpStatus.BAD_REQUEST, "OTP_EXPIRED",
                "This code has expired. Please request a new one.");
    }

    public static AuthFailureException otpAttemptsExceeded() {
        return new AuthFailureException(HttpStatus.BAD_REQUEST, "OTP_ATTEMPTS_EXCEEDED",
                "Too many incorrect attempts. Please request a new code.");
    }

    public static AuthFailureException invalidCredentials() {
        return new AuthFailureException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS",
                "Incorrect email or password. Repeated failures temporarily lock the account.");
    }

    public static AuthFailureException accountDisabled() {
        return new AuthFailureException(HttpStatus.FORBIDDEN, "ACCOUNT_DISABLED",
                "This account is not active. Please contact the restaurant.");
    }

    public static AuthFailureException notEligible() {
        return new AuthFailureException(HttpStatus.FORBIDDEN, "ACCOUNT_NOT_ELIGIBLE",
                "This mobile number cannot be used for customer login.");
    }
}
