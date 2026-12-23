package in.caffinogrand.api.payments.razorpay;

import in.caffinogrand.api.payments.service.PaymentGateway;
import in.caffinogrand.api.payments.service.UnavailablePaymentGateway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.util.Set;

/**
 * Chooses the payment gateway at start-up.
 * <ul>
 *   <li>RAZORPAY_ENABLED=false, or no Razorpay credentials at all → online payment unavailable.</li>
 *   <li>Credentials only partly set → the API refuses to start (a half-configured provider could take
 *       money without being able to verify webhooks).</li>
 *   <li>A live key ("rzp_live_…") → refused unless CAFFINO_PAYMENTS_LIVE_APPROVED=true. Live mode is not
 *       approved; keep it unset.</li>
 *   <li>The API base URL must be HTTPS (plain http only for localhost, used by the automated tests).</li>
 * </ul>
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties({RazorpayProperties.class, in.caffinogrand.api.payments.service.PaymentsProperties.class})
public class PaymentGatewayConfig {

    private static final Logger log = LoggerFactory.getLogger(PaymentGatewayConfig.class);
    private static final Set<String> LOCAL_HOSTS = Set.of("localhost", "127.0.0.1", "[::1]");

    @Bean
    PaymentGateway paymentGateway(RazorpayProperties props, ObjectMapper mapper) {
        if (!props.enabled() || props.credentialsBlank()) {
            log.info("Online payments are unavailable: {}", props.enabled() ? "Razorpay credentials are not set" : "RAZORPAY_ENABLED=false");
            return new UnavailablePaymentGateway();
        }
        validate(props);
        RazorpayGateway gateway = new RazorpayGateway(props, mapper);
        log.info("Online payments: Razorpay {} mode", gateway.mode());
        return gateway;
    }

    static void validate(RazorpayProperties p) {
        if (RazorpayProperties.blank(p.keyId()) || RazorpayProperties.blank(p.keySecret()) || RazorpayProperties.blank(p.webhookSecret())) {
            throw new IllegalStateException("Razorpay is partly configured: set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and "
                    + "RAZORPAY_WEBHOOK_SECRET together (or none of them).");
        }
        String key = p.keyId().trim();
        if (key.startsWith("rzp_live_")) {
            if (!p.liveApproved()) {
                throw new IllegalStateException("A live Razorpay key was configured but live payments are not approved. "
                        + "Use a Test Mode key (rzp_test_…).");
            }
        } else if (!key.startsWith("rzp_test_")) {
            throw new IllegalStateException("RAZORPAY_KEY_ID must be a Razorpay Test Mode key id (rzp_test_…).");
        }
        if (p.webhookSecret().trim().length() < 16) {
            throw new IllegalStateException("RAZORPAY_WEBHOOK_SECRET must be at least 16 characters.");
        }
        URI base = p.apiBaseUrl();
        boolean https = "https".equalsIgnoreCase(base.getScheme());
        boolean localHttp = "http".equalsIgnoreCase(base.getScheme()) && base.getHost() != null && LOCAL_HOSTS.contains(base.getHost());
        if (!https && !localHttp) {
            throw new IllegalStateException("RAZORPAY_API_BASE_URL must use HTTPS.");
        }
    }
}
