package in.caffinogrand.api.payments.razorpay;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.net.URI;
import java.time.Duration;

/**
 * Razorpay settings under {@code caffino.razorpay}. Secrets come only from the environment.
 *
 * @param enabled        RAZORPAY_ENABLED; online payments also need all three credentials
 * @param keyId          RAZORPAY_KEY_ID (public; "rzp_test_…" in Test Mode)
 * @param keySecret      RAZORPAY_KEY_SECRET (server only)
 * @param webhookSecret  RAZORPAY_WEBHOOK_SECRET (server only; the same value is set in the Razorpay Dashboard)
 * @param apiBaseUrl     Razorpay API; HTTPS, or http://localhost for the automated tests' fake server
 * @param liveApproved   CAFFINO_PAYMENTS_LIVE_APPROVED. Live keys ("rzp_live_…") are refused unless true.
 *                       Live mode is not approved: leave it unset.
 * @param allowWallets   also show wallets in Checkout (UPI, cards and net banking are always offered)
 * @param refundIdempotencyHeader RAZORPAY_REFUND_IDEMPOTENCY_HEADER (default false). Sends X-Refund-Idempotency with
 *                       refunds. Off by default: the header belongs to Razorpay's idempotent-refund feature, which is
 *                       not available on every account (Test Mode refunds were refused with "invalid request sent").
 *                       Duplicate protection does not depend on it: every refund has a unique receipt (Razorpay
 *                       refuses a duplicate receipt) and the app looks a refund up by receipt before any retry.
 */
@ConfigurationProperties(prefix = "caffino.razorpay")
public record RazorpayProperties(boolean enabled, String keyId, String keySecret, String webhookSecret, URI apiBaseUrl,
                                 boolean liveApproved, boolean allowWallets, Duration connectTimeout, Duration readTimeout,
                                 boolean refundIdempotencyHeader) {

    public RazorpayProperties {
        if (apiBaseUrl == null) apiBaseUrl = URI.create("https://api.razorpay.com");
        if (connectTimeout == null) connectTimeout = Duration.ofSeconds(5);
        if (readTimeout == null) readTimeout = Duration.ofSeconds(15);
    }

    boolean credentialsBlank() {
        return blank(keyId) && blank(keySecret) && blank(webhookSecret);
    }

    static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    /** Never prints the secrets. */
    @Override
    public String toString() {
        return "RazorpayProperties[enabled=" + enabled + ", keyId=" + keyId + ", apiBaseUrl=" + apiBaseUrl
                + ", liveApproved=" + liveApproved + ", allowWallets=" + allowWallets + ", refundIdempotencyHeader=" + refundIdempotencyHeader + "]";
    }
}
