package in.caffinogrand.api.payments.razorpay;

import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentPurpose;
import in.caffinogrand.api.payments.service.GatewayException;
import in.caffinogrand.api.payments.service.PaymentGateway;
import in.caffinogrand.api.payments.service.ProviderError;
import in.caffinogrand.api.payments.service.ProviderPayment;
import in.caffinogrand.api.payments.service.ProviderRefund;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Razorpay REST API (orders, payments, refunds) over HTTPS with Basic auth. Responses are parsed into
 * {@link ProviderPayment} / {@link ProviderRefund}; raw responses, card data and credentials are never
 * logged or stored. Every call has a connect and a read timeout.
 */
public class RazorpayGateway implements PaymentGateway {

    private static final Logger log = LoggerFactory.getLogger(RazorpayGateway.class);
    private static final Pattern PROVIDER_ID = Pattern.compile("^[A-Za-z0-9_]{1,64}$");
    /** Razorpay X-Refund-Idempotency: letters, digits, "_" and "-" only. */
    public static final Pattern IDEMPOTENCY_KEY = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

    private final RazorpayProperties props;
    private final ObjectMapper mapper;
    private final HttpClient http;
    private final String authorization;
    private final String mode;

    public RazorpayGateway(RazorpayProperties props, ObjectMapper mapper) {
        this.props = props;
        this.mapper = mapper;
        this.http = HttpClient.newBuilder().connectTimeout(props.connectTimeout()).followRedirects(HttpClient.Redirect.NEVER).build();
        this.authorization = "Basic " + Base64.getEncoder().encodeToString(
                (props.keyId().trim() + ":" + props.keySecret().trim()).getBytes(StandardCharsets.UTF_8));
        this.mode = props.keyId().trim().startsWith("rzp_live_") ? "LIVE" : "TEST";
    }

    @Override
    public boolean isAvailable() {
        return true;
    }

    @Override
    public String provider() {
        return "RAZORPAY";
    }

    @Override
    public String mode() {
        return mode;
    }

    @Override
    public String publicKeyId() {
        return props.keyId().trim();
    }

    @Override
    public String createProviderOrder(Payment payment) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("amount", Money.toPaise(payment.getAmount()));
        body.put("currency", payment.getCurrency());
        Map<String, String> notes = new LinkedHashMap<>();
        if (payment.getPurpose() == PaymentPurpose.ORDER) {
            body.put("receipt", "CG-ORDER-" + payment.getOrder().getOrderNumber());
            notes.put("purpose", "Food order");
            notes.put("order_number", String.valueOf(payment.getOrder().getOrderNumber()));
        } else {
            body.put("receipt", "CG-HALL-" + payment.getPartyHallBooking().getEnquiryNumber());
            notes.put("purpose", payment.getPurpose() == PaymentPurpose.PARTY_HALL_ADVANCE ? "Party hall advance" : "Party hall balance");
            notes.put("enquiry_number", String.valueOf(payment.getPartyHallBooking().getEnquiryNumber()));
        }
        notes.put("attempt", payment.getIdempotencyKey());
        body.put("notes", notes);
        JsonNode order = send("POST", "/v1/orders", body, null, "create order");
        String id = text(order, "id");
        if (id == null || !PROVIDER_ID.matcher(id).matches()) throw new GatewayException("Razorpay did not return an order id", false);
        long amount = number(order, "amount");
        if (amount != Money.toPaise(payment.getAmount())) {
            throw new GatewayException("Razorpay created the order with a different amount", false);
        }
        return id;
    }

    @Override
    public boolean verifyCheckoutSignature(String providerOrderId, String providerPaymentId, String signature) {
        return RazorpaySignatures.checkoutValid(props.keySecret().trim(), providerOrderId, providerPaymentId, signature);
    }

    @Override
    public boolean verifyWebhookSignature(byte[] payload, String signature) {
        return RazorpaySignatures.webhookValid(props.webhookSecret().trim(), payload, signature);
    }

    @Override
    public ProviderPayment fetchPayment(String providerPaymentId) {
        return payment(send("GET", "/v1/payments/" + segment(providerPaymentId), null, null, "fetch payment"));
    }

    @Override
    public List<ProviderPayment> fetchOrderPayments(String providerOrderId) {
        JsonNode list = send("GET", "/v1/orders/" + segment(providerOrderId) + "/payments", null, null, "fetch order payments");
        List<ProviderPayment> out = new ArrayList<>();
        for (JsonNode n : list.path("items")) out.add(payment(n));
        return out;
    }

    @Override
    public ProviderRefund createRefund(String providerPaymentId, long amountPaise, String receipt, Map<String, String> notes,
                                       String idempotencyKey) {
        if (props.refundIdempotencyHeader() && (idempotencyKey == null || !IDEMPOTENCY_KEY.matcher(idempotencyKey).matches())) {
            // Razorpay accepts only letters, digits, "_" and "-". Refuse locally rather than send a request it rejects.
            throw new GatewayException("Invalid refund idempotency key format", true);
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("amount", amountPaise);
        body.put("speed", "normal");
        body.put("receipt", receipt);
        if (notes != null && !notes.isEmpty()) body.put("notes", notes);
        // X-Refund-Idempotency only when enabled (RAZORPAY_REFUND_IDEMPOTENCY_HEADER). Without it, the unique receipt is
        // Razorpay's duplicate guard ("Duplicate receipt found"), and RefundService looks a refund up before any retry.
        String header = props.refundIdempotencyHeader() ? idempotencyKey : null;
        return refund(send("POST", "/v1/payments/" + segment(providerPaymentId) + "/refund", body, header, "create refund"));
    }

    @Override
    public List<ProviderRefund> fetchRefunds(String providerPaymentId) {
        JsonNode list = send("GET", "/v1/payments/" + segment(providerPaymentId) + "/refunds?count=100", null, null, "fetch refunds");
        List<ProviderRefund> out = new ArrayList<>();
        for (JsonNode n : list.path("items")) out.add(refund(n));
        return out;
    }

    @Override
    public ProviderRefund fetchRefund(String providerRefundId) {
        return refund(send("GET", "/v1/refunds/" + segment(providerRefundId), null, null, "fetch refund"));
    }

    // ------------------------------------------------------------------ parsing (also used for webhooks)

    public static ProviderPayment payment(JsonNode n) {
        return new ProviderPayment(text(n, "id"), text(n, "order_id"), number(n, "amount"), text(n, "currency"),
                text(n, "status"), text(n, "method"), text(n, "error_code"), text(n, "error_description"), time(n, "created_at"));
    }

    public static ProviderRefund refund(JsonNode n) {
        return new ProviderRefund(text(n, "id"), text(n, "payment_id"), number(n, "amount"), text(n, "status"),
                text(n, "receipt"), time(n, "created_at"));
    }

    static String text(JsonNode n, String field) {
        JsonNode v = n == null ? null : n.get(field);
        if (v == null || v.isNull() || v.isMissingNode() || !v.isValueNode()) return null;
        String s = v.asString();
        return s == null || s.isBlank() ? null : s;
    }

    static long number(JsonNode n, String field) {
        JsonNode v = n == null ? null : n.get(field);
        return v != null && v.isIntegralNumber() ? v.longValue() : -1;
    }

    static Instant time(JsonNode n, String field) {
        long s = number(n, field);
        return s > 0 ? Instant.ofEpochSecond(s) : null;
    }

    // ------------------------------------------------------------------ HTTP

    private JsonNode send(String method, String path, Object body, String idempotencyKey, String what) {
        HttpRequest.Builder req = HttpRequest.newBuilder(URI.create(props.apiBaseUrl().toString().replaceAll("/+$", "") + path))
                .timeout(props.readTimeout())
                .header("Authorization", authorization)
                .header("Accept", "application/json");
        if (idempotencyKey != null) req.header("X-Refund-Idempotency", idempotencyKey);
        if (body != null) {
            req.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)));
        } else {
            req.method(method, HttpRequest.BodyPublishers.noBody());
        }
        HttpResponse<String> res;
        try {
            res = http.send(req.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (IOException e) {
            log.warn("razorpay {} failed: {}", what, e.getClass().getSimpleName());
            throw new GatewayException("The payment provider could not be reached", false);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GatewayException("Interrupted while contacting the payment provider", false);
        }
        int status = res.statusCode();
        if (status >= 200 && status < 300) {
            try {
                return mapper.readTree(res.body());
            } catch (RuntimeException e) {
                throw new GatewayException("The payment provider sent an unreadable response", false);
            }
        }
        ProviderError error = providerError(status, res.body());
        String description = error.description();
        log.warn("razorpay {} refused: {}{}", what, error.summary(), description == null ? "" : " — " + description);
        boolean definitive = status >= 400 && status < 500 && status != 408 && status != 429;
        throw new GatewayException(description == null ? "The payment provider refused the request (HTTP " + status + ")" : description,
                definitive, error);
    }

    /**
     * Razorpay error bodies: {"error":{"code","description","source","step","reason","field","metadata"}}. Keeps the
     * sanitised code, description, source, step, reason and field; metadata and anything else are dropped.
     */
    static ProviderError providerError(int status, String body, ObjectMapper mapper) {
        try {
            JsonNode e = mapper.readTree(body).path("error");
            return ProviderError.of(status, text(e, "code"), text(e, "description"), text(e, "source"), text(e, "step"),
                    text(e, "reason"), text(e, "field"));
        } catch (RuntimeException ex) {
            return ProviderError.of(status, null, null, null, null, null, null);
        }
    }

    private ProviderError providerError(int status, String body) {
        return providerError(status, body, mapper);
    }

    private static String segment(String id) {
        if (id == null || !PROVIDER_ID.matcher(id).matches()) throw new GatewayException("Invalid provider id", true);
        return id;
    }
}
