package in.caffinogrand.api.common.security;

import in.caffinogrand.api.common.exception.ApiException;
import org.springframework.http.HttpStatus;

/** 429 Too Many Requests, with the number of seconds until the client may retry. */
public class RateLimitedException extends ApiException {

    private final long retryAfterSeconds;

    public RateLimitedException(long retryAfterSeconds) {
        this(retryAfterSeconds, "RATE_LIMITED", "Too many attempts. Please wait a moment and try again.");
    }

    public RateLimitedException(long retryAfterSeconds, String code, String message) {
        super(HttpStatus.TOO_MANY_REQUESTS, code, message);
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
