package in.caffinogrand.api.payments.service;

/**
 * The payment provider could not be reached or refused a request. The message never contains
 * credentials or raw provider responses; {@link #getProviderError()} carries the provider's sanitised
 * error detail when it answered with one.
 *
 * @see #isDefinitive()
 */
public class GatewayException extends RuntimeException {

    private final boolean definitive;
    private final ProviderError providerError;

    public GatewayException(String message, boolean definitive) {
        this(message, definitive, null);
    }

    public GatewayException(String message, boolean definitive, ProviderError providerError) {
        super(message);
        this.definitive = definitive;
        this.providerError = providerError;
    }

    /**
     * True when the provider answered and rejected the request (HTTP 4xx): repeating it will not help.
     * False for timeouts, network errors and provider errors (5xx), where the outcome is unknown.
     */
    public boolean isDefinitive() {
        return definitive;
    }

    /** Sanitised provider error detail (code, source, step, reason, field, HTTP status), or null. */
    public ProviderError getProviderError() {
        return providerError;
    }
}
