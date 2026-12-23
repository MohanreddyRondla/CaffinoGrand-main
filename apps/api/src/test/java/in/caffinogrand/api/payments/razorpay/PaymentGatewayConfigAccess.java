package in.caffinogrand.api.payments.razorpay;

import in.caffinogrand.api.payments.service.PaymentGateway;
import tools.jackson.databind.json.JsonMapper;

/** Test access to the package-private start-up checks of {@link PaymentGatewayConfig}. */
public final class PaymentGatewayConfigAccess {

    private PaymentGatewayConfigAccess() {
    }

    public static void validate(RazorpayProperties p) {
        PaymentGatewayConfig.validate(p);
    }

    public static PaymentGateway create(RazorpayProperties p) {
        return new PaymentGatewayConfig().paymentGateway(p, JsonMapper.builder().build());
    }
}
