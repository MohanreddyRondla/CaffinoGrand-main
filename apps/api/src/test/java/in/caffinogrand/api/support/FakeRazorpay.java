package in.caffinogrand.api.support;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import in.caffinogrand.api.payments.razorpay.RazorpaySignatures;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * In-process stand-in for the Razorpay REST API used by the automated tests (no network, no real keys).
 * Implements the calls the app makes: create order, fetch payment / order payments, create / list /
 * fetch refunds. Test helpers simulate a customer paying in Checkout and build signed webhooks.
 */
public final class FakeRazorpay {

    public static final String KEY_ID = "rzp_test_FAKEKEY0000001";
    public static final String KEY_SECRET = "fake-test-key-secret-0123456789";
    public static final String WEBHOOK_SECRET = "fake-test-webhook-secret-0123456789";

    private static final ObjectMapper JSON = JsonMapper.builder().build();
    private static FakeRazorpay instance;

    private final HttpServer server;
    private final AtomicInteger seq = new AtomicInteger();
    public final Map<String, Map<String, Object>> orders = new ConcurrentHashMap<>();
    public final Map<String, Map<String, Object>> payments = new ConcurrentHashMap<>();
    public final Map<String, Map<String, Object>> refunds = new ConcurrentHashMap<>();
    private final Map<String, String> refundByIdempotency = new ConcurrentHashMap<>();
    public final AtomicInteger refundCalls = new AtomicInteger();
    public final AtomicInteger orderCalls = new AtomicInteger();
    /** Every X-Refund-Idempotency header received, in order. */
    public final List<String> refundIdempotencyKeys = new java.util.concurrent.CopyOnWriteArrayList<>();
    /** Every refund receipt received, in order. */
    public final List<String> refundReceipts = new java.util.concurrent.CopyOnWriteArrayList<>();
    /** Next "list refunds" call returns an empty list (simulates Razorpay not showing a refund yet). */
    public volatile boolean hideRefundsInNextList;
    /** When true every call answers HTTP 503 (provider down). */
    public volatile boolean down;
    /** Status given to new refunds: "processed" (Test Mode usually) or "pending". */
    public volatile String refundStatus = "processed";
    /** When true, a refund is created but the response is lost (HTTP 504) — the app must not refund twice. */
    public volatile boolean loseNextRefundResponse;
    /** Next refund request: record its idempotency key, create nothing, answer HTTP 500 (outcome unknown to the app). */
    public volatile boolean serverErrorOnNextRefund;
    /** Next refund request: refuse it definitively with Razorpay's generic HTTP 400 "invalid request sent" (seen in Test Mode, 2026-11-12). */
    public volatile boolean rejectNextRefund;

    private FakeRazorpay() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", this::handle);
        server.start();
    }

    public static synchronized FakeRazorpay get() {
        if (instance == null) {
            try {
                instance = new FakeRazorpay();
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        }
        return instance;
    }

    public String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    public void reset() {
        orders.clear();
        payments.clear();
        refunds.clear();
        refundByIdempotency.clear();
        refundCalls.set(0);
        orderCalls.set(0);
        refundIdempotencyKeys.clear();
        refundReceipts.clear();
        hideRefundsInNextList = false;
        down = false;
        refundStatus = "processed";
        loseNextRefundResponse = false;
        serverErrorOnNextRefund = false;
        rejectNextRefund = false;
    }

    // ------------------------------------------------------------------ test helpers

    /** Customer pays in Checkout: creates a payment on the order with the given status (captured / authorized / failed). */
    public Map<String, Object> pay(String orderId, String status, String method) {
        Map<String, Object> order = orders.get(orderId);
        if (order == null) throw new IllegalArgumentException("unknown order " + orderId);
        return payWithAmount(orderId, status, method, ((Number) order.get("amount")).longValue());
    }

    public Map<String, Object> payWithAmount(String orderId, String status, String method, long amount) {
        String id = "pay_FAKE" + seq.incrementAndGet();
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("id", id);
        p.put("entity", "payment");
        p.put("amount", amount);
        p.put("currency", "INR");
        p.put("status", status);
        p.put("order_id", orderId);
        p.put("method", method);
        p.put("captured", "captured".equals(status));
        p.put("amount_refunded", 0);
        if ("failed".equals(status)) {
            p.put("error_code", "BAD_REQUEST_ERROR");
            p.put("error_description", "Payment was declined by the bank (test)");
        }
        p.put("created_at", Instant.now().getEpochSecond() + seq.get());
        payments.put(id, p);
        if ("captured".equals(status)) orders.get(orderId).put("status", "paid");
        return p;
    }

    public void capture(String paymentId) {
        Map<String, Object> p = payments.get(paymentId);
        p.put("status", "captured");
        p.put("captured", true);
        orders.get((String) p.get("order_id")).put("status", "paid");
    }

    /** What Checkout hands the browser on success. */
    public static String checkoutSignature(String orderId, String paymentId) {
        return RazorpaySignatures.hmacHex(KEY_SECRET, (orderId + "|" + paymentId).getBytes(StandardCharsets.UTF_8));
    }

    public static String webhookSignature(String body) {
        return RazorpaySignatures.hmacHex(WEBHOOK_SECRET, body.getBytes(StandardCharsets.UTF_8));
    }

    /** A webhook body in Razorpay's format for a payment event. */
    public String paymentWebhook(String event, String paymentId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("payment", Map.of("entity", payments.get(paymentId)));
        if ("order.paid".equals(event)) {
            payload.put("order", Map.of("entity", orders.get((String) payments.get(paymentId).get("order_id"))));
        }
        return envelope(event, payload, List.of("payment"));
    }

    public String refundWebhook(String event, String refundId) {
        Map<String, Object> refund = refunds.get(refundId);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("refund", Map.of("entity", refund));
        payload.put("payment", Map.of("entity", payments.get((String) refund.get("payment_id"))));
        return envelope(event, payload, List.of("refund", "payment"));
    }

    private static String envelope(String event, Map<String, Object> payload, List<String> contains) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("entity", "event");
        m.put("account_id", "acc_FAKE");
        m.put("event", event);
        m.put("contains", contains);
        m.put("payload", payload);
        m.put("created_at", Instant.now().getEpochSecond());
        return JSON.writeValueAsString(m);
    }

    /** A refund made in the Razorpay Dashboard (not through the app). */
    public Map<String, Object> dashboardRefund(String paymentId, long amount) {
        return createRefund(paymentId, amount, null, Map.of());
    }

    // ------------------------------------------------------------------ HTTP

    private void handle(HttpExchange ex) throws IOException {
        try {
            if (down) {
                send(ex, 503, Map.of("error", Map.of("code", "SERVER_ERROR", "description", "Service unavailable (test)")));
                return;
            }
            String expected = "Basic " + Base64.getEncoder().encodeToString((KEY_ID + ":" + KEY_SECRET).getBytes(StandardCharsets.UTF_8));
            if (!expected.equals(ex.getRequestHeaders().getFirst("Authorization"))) {
                send(ex, 401, Map.of("error", Map.of("code", "BAD_REQUEST_ERROR", "description", "Authentication failed")));
                return;
            }
            String path = ex.getRequestURI().getPath();
            String method = ex.getRequestMethod();
            byte[] raw = ex.getRequestBody().readAllBytes();
            JsonNode body = raw.length == 0 ? null : JSON.readTree(raw);
            String[] parts = path.split("/");
            if ("POST".equals(method) && path.equals("/v1/orders")) {
                orderCalls.incrementAndGet();
                String id = "order_FAKE" + seq.incrementAndGet();
                Map<String, Object> o = new LinkedHashMap<>();
                o.put("id", id);
                o.put("entity", "order");
                o.put("amount", body.get("amount").longValue());
                o.put("currency", body.get("currency").asString());
                o.put("receipt", body.get("receipt").asString());
                o.put("status", "created");
                orders.put(id, o);
                send(ex, 200, o);
            } else if ("GET".equals(method) && parts.length == 5 && parts[2].equals("orders") && parts[4].equals("payments")) {
                List<Map<String, Object>> items = new ArrayList<>(payments.values().stream().filter(p -> parts[3].equals(p.get("order_id"))).toList());
                send(ex, 200, Map.of("entity", "collection", "count", items.size(), "items", items));
            } else if ("GET".equals(method) && parts.length == 4 && parts[2].equals("payments")) {
                Map<String, Object> p = payments.get(parts[3]);
                if (p == null) send(ex, 400, Map.of("error", Map.of("code", "BAD_REQUEST_ERROR", "description", "The id provided does not exist")));
                else send(ex, 200, p);
            } else if ("POST".equals(method) && parts.length == 5 && parts[2].equals("payments") && parts[4].equals("refund")) {
                refundCalls.incrementAndGet();
                String key = ex.getRequestHeaders().getFirst("X-Refund-Idempotency");
                refundIdempotencyKeys.add(String.valueOf(key));
                refundReceipts.add(String.valueOf(body.path("receipt").asString(null)));
                if (key != null && !key.matches("^[A-Za-z0-9_-]+$")) {
                    // Same rule and message as Razorpay (seen in Test Mode on 2026-11-12).
                    send(ex, 400, Map.of("error", Map.of("code", "BAD_REQUEST_ERROR",
                            "description", "The idempotency key must only contain alphanumeric characters, underscores, and hyphens.")));
                    return;
                }
                if (serverErrorOnNextRefund) {
                    serverErrorOnNextRefund = false;
                    send(ex, 500, Map.of("error", Map.of("code", "SERVER_ERROR", "description", "Temporary failure (test)")));
                    return;
                }
                if (rejectNextRefund) {
                    rejectNextRefund = false;
                    // Razorpay's error shape: code, description, source, step, reason, field, metadata (ids of the payment).
                    send(ex, 400, Map.of("error", Map.of("code", "BAD_REQUEST_ERROR", "description", "invalid request sent",
                            "source", "business", "step", "payment_initiation", "reason", "input_validation_failed", "field", "amount",
                            "metadata", Map.of("payment_id", parts[3], "order_id", "order_FAKEMETA"))));
                    return;
                }
                String receipt = body.path("receipt").asString(null);
                if (receipt != null && refunds.values().stream().anyMatch(x -> parts[3].equals(x.get("payment_id")) && receipt.equals(x.get("receipt")))) {
                    // Razorpay treats the receipt as an idempotency key for normal refunds.
                    send(ex, 400, Map.of("error", Map.of("code", "BAD_REQUEST_ERROR", "description", "Duplicate receipt found for this refund request.")));
                    return;
                }
                if (key != null && refundByIdempotency.containsKey(key)) {
                    send(ex, 200, refunds.get(refundByIdempotency.get(key)));
                    return;
                }
                Map<String, Object> p = payments.get(parts[3]);
                long amount = body.get("amount").longValue();
                long refunded = refunds.values().stream().filter(r -> parts[3].equals(r.get("payment_id")) && !"failed".equals(r.get("status")))
                        .mapToLong(r -> ((Number) r.get("amount")).longValue()).sum();
                if (p == null || !"captured".equals(p.get("status")) && !"refunded".equals(p.get("status"))
                        || refunded + amount > ((Number) p.get("amount")).longValue()) {
                    send(ex, 400, Map.of("error", Map.of("code", "BAD_REQUEST_ERROR",
                            "description", "The refund amount provided is greater than amount captured")));
                    return;
                }
                Map<String, Object> r = createRefund(parts[3], amount, receipt, Map.of());
                if (key != null) refundByIdempotency.put(key, (String) r.get("id"));
                if (loseNextRefundResponse) {
                    loseNextRefundResponse = false;
                    send(ex, 504, Map.of("error", Map.of("code", "GATEWAY_ERROR", "description", "Timed out (test)")));
                    return;
                }
                send(ex, 200, r);
            } else if ("GET".equals(method) && parts.length == 5 && parts[2].equals("payments") && parts[4].equals("refunds")) {
                List<Map<String, Object>> items = hideRefundsInNextList ? List.of()
                        : refunds.values().stream().filter(r -> parts[3].equals(r.get("payment_id"))).toList();
                hideRefundsInNextList = false;
                send(ex, 200, Map.of("entity", "collection", "count", items.size(), "items", items));
            } else if ("GET".equals(method) && parts.length == 4 && parts[2].equals("refunds")) {
                Map<String, Object> r = refunds.get(parts[3]);
                if (r == null) send(ex, 400, Map.of("error", Map.of("code", "BAD_REQUEST_ERROR", "description", "The id provided does not exist")));
                else send(ex, 200, r);
            } else {
                send(ex, 404, Map.of("error", Map.of("code", "NOT_FOUND", "description", "Unknown endpoint")));
            }
        } catch (RuntimeException e) {
            send(ex, 500, Map.of("error", Map.of("code", "SERVER_ERROR", "description", String.valueOf(e))));
        }
    }

    private Map<String, Object> createRefund(String paymentId, long amount, String receipt, Map<String, String> notes) {
        String id = "rfnd_FAKE" + seq.incrementAndGet();
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("id", id);
        r.put("entity", "refund");
        r.put("amount", amount);
        r.put("currency", "INR");
        r.put("payment_id", paymentId);
        r.put("receipt", receipt);
        r.put("status", refundStatus);
        r.put("notes", notes);
        r.put("created_at", Instant.now().getEpochSecond());
        refunds.put(id, r);
        Map<String, Object> p = payments.get(paymentId);
        if (p != null) {
            long total = refunds.values().stream().filter(x -> paymentId.equals(x.get("payment_id"))).mapToLong(x -> ((Number) x.get("amount")).longValue()).sum();
            p.put("amount_refunded", total);
            if (total >= ((Number) p.get("amount")).longValue()) p.put("status", "refunded");
        }
        return r;
    }

    private static void send(HttpExchange ex, int status, Object body) throws IOException {
        byte[] bytes = JSON.writeValueAsBytes(body);
        ex.getResponseHeaders().add("Content-Type", "application/json");
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(bytes);
        }
    }
}
