package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.payments.domain.Payment;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Map;

/**
 * Used when no payment provider is configured (no Razorpay keys, or RAZORPAY_ENABLED=false). It never
 * reports a payment as successful and never accepts a signature, so no order can be marked paid online.
 */
public class UnavailablePaymentGateway implements PaymentGateway {

    @Override
    public boolean isAvailable() {
        return false;
    }

    @Override
    public String provider() {
        return "NONE";
    }

    @Override
    public String mode() {
        return null;
    }

    @Override
    public String publicKeyId() {
        return null;
    }

    @Override
    public String createProviderOrder(Payment payment) {
        throw unavailable();
    }

    @Override
    public boolean verifyCheckoutSignature(String providerOrderId, String providerPaymentId, String signature) {
        return false;
    }

    @Override
    public boolean verifyWebhookSignature(byte[] payload, String signature) {
        return false;
    }

    @Override
    public ProviderPayment fetchPayment(String providerPaymentId) {
        throw new GatewayException("Online payments are not configured", false);
    }

    @Override
    public List<ProviderPayment> fetchOrderPayments(String providerOrderId) {
        throw new GatewayException("Online payments are not configured", false);
    }

    @Override
    public ProviderRefund createRefund(String providerPaymentId, long amountPaise, String receipt, Map<String, String> notes,
                                       String idempotencyKey) {
        throw new GatewayException("Online payments are not configured", false);
    }

    @Override
    public List<ProviderRefund> fetchRefunds(String providerPaymentId) {
        throw new GatewayException("Online payments are not configured", false);
    }

    @Override
    public ProviderRefund fetchRefund(String providerRefundId) {
        throw new GatewayException("Online payments are not configured", false);
    }

    static ApiException unavailable() {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PAYMENT_METHOD_UNAVAILABLE",
                "Online payment is not available right now. Please choose Pay at pickup.");
    }
}
