package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.payments.domain.Payment;

import java.util.List;
import java.util.Map;

/**
 * Online payment provider. Two implementations exist: {@link UnavailablePaymentGateway} (no provider
 * configured; refuses everything) and {@code RazorpayGateway} (Razorpay, Test Mode unless live mode is
 * explicitly approved). {@code PaymentGatewayConfig} picks one at start-up.
 *
 * <p>Credentials come only from environment variables (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET /
 * RAZORPAY_WEBHOOK_SECRET). Only the public key id ever reaches the browser.
 *
 * <p>Trust rules:
 * <ol>
 *   <li>Checkout creates the order as PENDING_PAYMENT and one {@link Payment} (RAZORPAY) with a Razorpay
 *       order for the server-calculated amount.</li>
 *   <li>The browser's Checkout result (ids + signature) is only a hint: the server verifies the
 *       signature and then reads the payment from the provider API ({@link #fetchPayment}) before
 *       anything changes.</li>
 *   <li>Webhooks are stored first, signature-verified, deduplicated and converted to a
 *       {@link VerifiedPaymentEvent}; {@link PaymentEventProcessor} applies them idempotently.</li>
 * </ol>
 */
public interface PaymentGateway {

    /** True when a provider is configured and switched on (Test Mode counts). */
    boolean isAvailable();

    String provider();

    /** "TEST" or "LIVE"; null when unavailable. */
    String mode();

    /** Public key id for the browser's Checkout. Never the key secret. */
    String publicKeyId();

    /** Creates the provider-side order for a payment attempt and returns its id. */
    String createProviderOrder(Payment payment);

    boolean verifyCheckoutSignature(String providerOrderId, String providerPaymentId, String signature);

    /** Verifies the webhook signature over the exact bytes received. */
    boolean verifyWebhookSignature(byte[] payload, String signature);

    ProviderPayment fetchPayment(String providerPaymentId);

    List<ProviderPayment> fetchOrderPayments(String providerOrderId);

    /**
     * Asks the provider to refund part or all of a captured payment.
     *
     * @param receipt        our reference, used to find the refund again if the response is lost
     * @param idempotencyKey sent to the provider so a retried request cannot create a second refund
     */
    ProviderRefund createRefund(String providerPaymentId, long amountPaise, String receipt, Map<String, String> notes,
                                String idempotencyKey);

    List<ProviderRefund> fetchRefunds(String providerPaymentId);

    ProviderRefund fetchRefund(String providerRefundId);
}
