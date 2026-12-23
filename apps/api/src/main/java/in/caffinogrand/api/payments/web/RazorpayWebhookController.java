package in.caffinogrand.api.payments.web;

import in.caffinogrand.api.payments.service.RazorpayWebhookService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * Razorpay webhook endpoint. No session and no CSRF token: the HMAC signature over the raw body is the
 * authentication. The body is read as bytes so the signature is checked over exactly what was sent.
 * Responses carry no details.
 */
@RestController
@Tag(name = "Payments – Webhooks", description = "Razorpay webhook receiver (signature-verified).")
public class RazorpayWebhookController {

    private final RazorpayWebhookService service;

    public RazorpayWebhookController(RazorpayWebhookService service) {
        this.service = service;
    }

    @PostMapping(path = "/api/v1/webhooks/razorpay", consumes = MediaType.ALL_VALUE)
    @Operation(summary = "Receive a Razorpay webhook",
            description = "Configure this URL in the Razorpay Dashboard with the same secret as RAZORPAY_WEBHOOK_SECRET.")
    public ResponseEntity<Void> receive(@RequestBody(required = false) byte[] body,
                                        @RequestHeader(name = "X-Razorpay-Signature", required = false) String signature,
                                        @RequestHeader(name = "X-Razorpay-Event-Id", required = false) String eventId) {
        RazorpayWebhookService.Result r = service.receive(body, signature, eventId);
        HttpStatus status = switch (r) {
            case PROCESSED, DUPLICATE, IGNORED -> HttpStatus.OK;
            case INVALID_SIGNATURE, MALFORMED -> HttpStatus.BAD_REQUEST;
            case TOO_LARGE -> HttpStatus.CONTENT_TOO_LARGE;
            case FAILED -> HttpStatus.INTERNAL_SERVER_ERROR;
        };
        return ResponseEntity.status(status).build();
    }
}
