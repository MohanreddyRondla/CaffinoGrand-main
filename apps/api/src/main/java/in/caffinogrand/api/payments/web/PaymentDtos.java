package in.caffinogrand.api.payments.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Online payment API shapes (customer checkout, staff payment management). Amounts are decimal strings. */
public final class PaymentDtos {

    private PaymentDtos() {
    }

    // ------------------------------------------------------------------ customer

    /**
     * Everything the browser needs to open Razorpay Checkout. Contains the public key id only.
     *
     * @param mode       TEST while Razorpay Test Mode keys are used (no real money moves)
     * @param amountPaise amount in paise, as Razorpay Checkout expects
     * @param expiresAt  food orders: when the unpaid order will be cancelled; null for party hall payments
     */
    public record CheckoutSession(String provider, String mode, String keyId, String providerOrderId, long amountPaise,
                                  String amount, String currency, String name, String description, Prefill prefill,
                                  boolean allowWallets, Instant expiresAt) {
    }

    public record Prefill(String name, String contact, String email) {
    }

    public record VerifyRequest(
            @NotBlank @Size(max = 64) @Pattern(regexp = "^[A-Za-z0-9_]+$") String razorpayOrderId,
            @NotBlank @Size(max = 64) @Pattern(regexp = "^[A-Za-z0-9_]+$") String razorpayPaymentId,
            @NotBlank @Size(max = 128) @Pattern(regexp = "^[A-Fa-f0-9]+$") String razorpaySignature) {
    }

    /** Customer-safe refund line. status: PENDING, PROCESSED, FAILED. */
    public record RefundInfo(String amount, String status, Instant requestedAt, Instant processedAt) {
    }

    /**
     * Online payment state shown to the customer on order tracking.
     *
     * @param state   AWAITING (not paid yet), PROCESSING (provider confirming), PAID, FAILED (last attempt failed,
     *                can retry), EXPIRED (window closed, order cancelled), REFUNDED / PARTIALLY_REFUNDED
     * @param canPay  "Pay now" / "Retry payment" is offered
     */
    public record OrderPaymentInfo(String state, boolean canPay, Instant payBy, String failureReason, String method,
                                   boolean testMode, List<RefundInfo> refunds) {
    }

    /** Party hall: what can be paid online now. kind: ADVANCE or BALANCE. */
    public record HallOnlinePayment(boolean available, String kind, String amountDue, boolean processing, boolean testMode) {
    }

    public record HallPaymentLine(String kind, String method, String status, String amount, String refundedAmount, Instant receivedAt) {
    }

    /** Staff view: a customer's online hall payment that may still complete (Checkout opened recently, or authorised). */
    public record HallAttemptInProgress(String kind, String amount, String status, Instant startedAt, Instant checkoutClosesAt) {
    }

    public record HallPayRequest(@NotNull @Pattern(regexp = "^(ADVANCE|BALANCE)$") String kind) {
    }

    // ------------------------------------------------------------------ staff

    public record PaymentRow(UUID id, String purpose, String reference, Long orderNumber, Long enquiryNumber, String method,
                             String status, String amount, String amountRefunded, String providerOrderId, String providerMethod,
                             Instant createdAt, Instant capturedAt, boolean attention) {
    }

    public record PaymentPage(List<PaymentRow> payments, int page, int totalPages, long total) {
    }

    public record TransactionLine(String type, String status, String amount, String providerPaymentId, String providerMethod,
                                  String error, String source, boolean signatureVerified, Instant occurredAt) {
    }

    public record RefundLine(UUID id, String amount, String status, String source, String reason, String providerRefundId,
                             String initiatedBy, int submitAttempts, String failureReason, Instant createdAt, Instant processedAt,
                             @Schema(description = "Sanitised provider error when the provider refused the refund: httpStatus, code, description, source, step, reason, field")
                             java.util.Map<String, Object> providerError) {
    }

    public record WebhookLine(UUID id, String eventType, String status, boolean signatureValid, int attempts, String lastError,
                              Instant receivedAt, Instant processedAt) {
    }

    /** allowedActions: RECHECK, REFUND (filtered by permission). */
    public record PaymentDetail(PaymentRow payment, String customerName, String failureReason, String refundable,
                                String collectedBy, List<TransactionLine> transactions, List<RefundLine> refunds,
                                List<WebhookLine> webhooks, List<String> allowedActions, String gatewayMode) {
    }

    public record RefundRequest(
            @NotNull @DecimalMin(value = "0.01", message = "Enter an amount above ₹0") @Digits(integer = 10, fraction = 2) BigDecimal amount,
            @NotBlank(message = "Please give a reason") @Size(min = 3, max = 300) String reason) {
    }

    @Schema(description = "One reconciliation issue. type: AMOUNT_MISMATCH, AUTHORIZED_NOT_CAPTURED, CLOSED_ORDER_PAID, "
            + "REFUND_PENDING, REFUND_FAILED, WEBHOOK_FAILED, INVALID_SIGNATURES, HALL_OVERPAID, HALL_PAID_WHILE_CLOSED, PROVIDER_UNREACHABLE")
    public record Issue(String type, String message, UUID paymentId, String reference) {
    }

    public record ReportView(UUID id, String trigger, String runBy, Instant periodStart, Instant periodEnd, int capturedCount,
                             String capturedAmount, int refundedCount, String refundedAmount, int failedCount, int checkedCount,
                             int correctedCount, boolean providerReachable, List<Issue> issues, Instant createdAt) {
    }

    public record Overview(boolean available, String mode, ReportView latest, List<ReportView> history) {
    }
}
