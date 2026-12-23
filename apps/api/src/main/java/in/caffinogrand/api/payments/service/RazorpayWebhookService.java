package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.security.RateLimitedException;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.common.security.RequestContext;
import in.caffinogrand.api.payments.domain.PaymentEventSource;
import in.caffinogrand.api.payments.domain.PaymentProvider;
import in.caffinogrand.api.payments.domain.PaymentWebhookEvent;
import in.caffinogrand.api.payments.domain.WebhookEventStatus;
import in.caffinogrand.api.payments.razorpay.RazorpayGateway;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.repository.PaymentWebhookEventRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Razorpay webhooks: <b>store → verify → deduplicate → process → acknowledge</b>.
 *
 * <ul>
 *   <li>Every valid delivery is stored before processing, keyed by X-Razorpay-Event-Id (unique), so a
 *       redelivery is recognised and not applied twice. Two simultaneous deliveries of one event wait for
 *       each other on the stored row.</li>
 *   <li>The signature is checked over the exact bytes received. An invalid delivery is stored under its
 *       own hash (so it can never occupy a real event id), never processed, audited, and answered 400.
 *       Storage of invalid deliveries is rate-limited per IP.</li>
 *   <li>Out-of-order and late events are safe: {@link PaymentEventProcessor} never downgrades and
 *       records each provider payment event once.</li>
 *   <li>If processing fails the event is marked FAILED with the error and answered 500, so Razorpay
 *       retries; a retry reprocesses it. Reconciliation also retries FAILED events.</li>
 * </ul>
 */
@Service
public class RazorpayWebhookService {

    private static final Logger log = LoggerFactory.getLogger(RazorpayWebhookService.class);
    public static final int MAX_BYTES = 256 * 1024;
    private static final Pattern EVENT_ID = Pattern.compile("^[A-Za-z0-9_]{1,90}$");

    public enum Result { PROCESSED, DUPLICATE, IGNORED, INVALID_SIGNATURE, MALFORMED, TOO_LARGE, FAILED }

    private final PaymentGateway gateway;
    private final PaymentWebhookEventRepository events;
    private final PaymentRepository payments;
    private final PaymentEventProcessor processor;
    private final RefundService refunds;
    private final RateLimiter rateLimiter;
    private final AuditService audit;
    private final ObjectMapper mapper;
    private final TransactionTemplate tx;
    private final Clock clock;

    public RazorpayWebhookService(PaymentGateway gateway, PaymentWebhookEventRepository events, PaymentRepository payments,
                                  PaymentEventProcessor processor, RefundService refunds, RateLimiter rateLimiter,
                                  AuditService audit, ObjectMapper mapper, TransactionTemplate tx, Clock clock) {
        this.gateway = gateway;
        this.events = events;
        this.payments = payments;
        this.processor = processor;
        this.refunds = refunds;
        this.rateLimiter = rateLimiter;
        this.audit = audit;
        this.mapper = mapper;
        this.tx = tx;
        this.clock = clock;
    }

    public Result receive(byte[] body, String signature, String eventIdHeader) {
        if (body == null || body.length == 0) return Result.MALFORMED;
        if (body.length > MAX_BYTES) return Result.TOO_LARGE;
        JsonNode root;
        try {
            root = mapper.readTree(body);
        } catch (RuntimeException e) {
            return Result.MALFORMED;
        }
        String type = RazorpayGatewayText.text(root, "event");
        if (type == null || type.length() > 100) return Result.MALFORMED;
        String sha = sha256(body);
        String payload = new String(body, StandardCharsets.UTF_8);

        if (!gateway.verifyWebhookSignature(body, signature)) {
            try {
                rateLimiter.consume("webhook-invalid", String.valueOf(RequestContext.clientIp()), 30, Duration.ofMinutes(10));
                tx.executeWithoutResult(s -> events.insertIfAbsent("RAZORPAY", "invalid:" + sha, type, false, payload, sha,
                        WebhookEventStatus.IGNORED.name(), "Invalid signature", clock.instant()));
                audit.record(AuditService.AuditEvent.of(AuditActions.PAYMENT_WEBHOOK_REJECTED, ActorType.SYSTEM, null,
                        "payment_webhook_event", null, Map.of("eventType", type, "reason", "Invalid signature")));
            } catch (RateLimitedException e) {
                log.warn("too many invalid webhook deliveries; not storing");
            }
            return Result.INVALID_SIGNATURE;
        }

        String eventId = eventIdHeader != null && EVENT_ID.matcher(eventIdHeader.trim()).matches()
                ? eventIdHeader.trim() : "sha:" + sha;
        Integer inserted = tx.execute(s -> events.insertIfAbsent("RAZORPAY", eventId, type, true, payload, sha,
                WebhookEventStatus.RECEIVED.name(), null, clock.instant()));
        Result r = process(eventId);
        return r == Result.PROCESSED && (inserted == null || inserted == 0) ? Result.DUPLICATE : r;
    }

    /** Processes (or re-processes after a failure) a stored, signature-valid event. */
    public Result process(String eventId) {
        try {
            return tx.execute(s -> {
                PaymentWebhookEvent e = events.findForUpdate(PaymentProvider.RAZORPAY, eventId).orElse(null);
                if (e == null || !e.isSignatureValid()) return Result.IGNORED;
                if (e.getStatus() == WebhookEventStatus.PROCESSED) return Result.PROCESSED;
                if (e.getStatus() == WebhookEventStatus.IGNORED) return Result.IGNORED;
                e.setProcessingAttempts(e.getProcessingAttempts() + 1);
                String note = route(e, mapper.readTree(e.getPayload()));
                e.setStatus(note == null ? WebhookEventStatus.PROCESSED : WebhookEventStatus.IGNORED);
                e.setLastError(note);
                e.setProcessedAt(clock.instant());
                return note == null ? Result.PROCESSED : Result.IGNORED;
            });
        } catch (RuntimeException ex) {
            log.error("webhook {} failed: {}", eventId, ex.getClass().getSimpleName());
            String message = ex.getClass().getSimpleName() + (ex.getMessage() == null ? "" : ": " + ex.getMessage());
            tx.executeWithoutResult(s -> events.findForUpdate(PaymentProvider.RAZORPAY, eventId).ifPresent(e -> {
                e.setProcessingAttempts(e.getProcessingAttempts() + 1);
                e.setStatus(WebhookEventStatus.FAILED);
                e.setLastError(message.length() > 1000 ? message.substring(0, 1000) : message);
            }));
            return Result.FAILED;
        }
    }

    /** Returns null when applied, or the reason the event was ignored. */
    private String route(PaymentWebhookEvent stored, JsonNode root) {
        String type = stored.getEventType();
        JsonNode paymentEntity = root.path("payload").path("payment").path("entity");
        switch (type) {
            case "payment.authorized", "payment.captured", "payment.failed", "order.paid" -> {
                if (paymentEntity.isMissingNode()) return "No payment in the event";
                ProviderPayment pp = RazorpayGateway.payment(paymentEntity);
                VerifiedPaymentEvent.Type t = switch (type) {
                    case "payment.authorized" -> VerifiedPaymentEvent.Type.AUTHORIZED;
                    case "payment.failed" -> VerifiedPaymentEvent.Type.FAILED;
                    default -> VerifiedPaymentEvent.Type.CAPTURED;
                };
                VerifiedPaymentEvent ev = ProviderEvents.of(pp, t, PaymentEventSource.WEBHOOK, clock.instant());
                if (ev == null) return "The payment has no order id";
                // Apply first: the processor locks the payment row (pessimistic). Reading the payment before that would
                // leave a stale copy in this transaction and fail with an optimistic-lock error when another delivery
                // (or the Checkout result) updated it concurrently.
                PaymentEventProcessor.Outcome o = processor.apply(ev);
                payments.findByRazorpayOrderId(pp.orderId()).ifPresent(stored::setPayment);
                return o == PaymentEventProcessor.Outcome.UNKNOWN_PAYMENT ? "Not a payment created by this app" : null;
            }
            case "refund.created", "refund.processed", "refund.failed" -> {
                JsonNode refund = root.path("payload").path("refund").path("entity");
                if (refund.isMissingNode()) return "No refund in the event";
                ProviderRefund pr = RazorpayGateway.refund(refund);
                String status = switch (type) {
                    case "refund.processed" -> "processed";
                    case "refund.failed" -> "failed";
                    default -> pr.status();
                };
                ProviderRefund normalised = new ProviderRefund(pr.id(), pr.paymentId(), pr.amountPaise(), status, pr.receipt(), pr.createdAt());
                return refunds.applyProviderRefund(normalised) ? null : "Not a payment created by this app";
            }
            default -> {
                return "Event type not used";
            }
        }
    }

    static String sha256(byte[] body) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Small accessor so this class does not depend on Jackson node details. */
    static final class RazorpayGatewayText {
        private RazorpayGatewayText() {
        }

        static String text(JsonNode n, String field) {
            JsonNode v = n == null ? null : n.get(field);
            return v == null || !v.isString() ? null : v.asString();
        }
    }
}
