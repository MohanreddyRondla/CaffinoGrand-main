package in.caffinogrand.api.orders.web;

import in.caffinogrand.api.orders.domain.FulfilmentType;
import in.caffinogrand.api.orders.domain.OrderPaymentMethod;
import in.caffinogrand.api.orders.domain.VehicleType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Request and response bodies for cart, checkout, order tracking and the kitchen board. Amounts are
 * decimal strings ("199.00") so no client ever handles money as a float. Requests never carry
 * prices: the server prices everything from the menu.
 */
public final class OrderDtos {

    private OrderDtos() {
    }

    // ------------------------------------------------------------------ cart

    @Schema(description = "One cart line. No prices: the server looks them up.")
    public record CartLine(
            @NotNull UUID menuItemId,
            @Schema(description = "Chosen portion (required when the dish has portions)") UUID portionId,
            @Size(max = 20) List<@NotNull UUID> addOnIds,
            @Min(value = 1, message = "Quantity must be at least 1") @Max(value = 99, message = "Quantity can be at most 99") int quantity,
            @Size(max = 200) String note) {

        public List<UUID> addOns() {
            return addOnIds == null ? List.of() : addOnIds;
        }
    }

    public record QuoteRequest(
            @NotNull @Size(max = 50, message = "A cart can hold at most 50 lines") List<@Valid @NotNull CartLine> lines,
            @Size(max = 30) String couponCode,
            @Schema(description = "Chosen pickup method, when known; lets pickup-specific coupons be checked before checkout") FulfilmentType fulfilmentType) {
    }

    public record SavedCart(@NotNull @Size(max = 50) List<@Valid @NotNull CartLine> lines) {
    }

    /**
     * @param issue null when the line can be ordered, otherwise ITEM_NOT_FOUND, ITEM_UNAVAILABLE,
     *              OPTION_INVALID, OPTION_UNAVAILABLE, PORTION_REQUIRED or PRICE_ON_REQUEST
     */
    public record QuoteLine(int index, UUID menuItemId, String slug, String name, String dietType, String imageUrl,
                            UUID portionId, String portionName, List<UUID> addOnIds, List<String> addOnNames,
                            int quantity, String unitPrice, String lineTotal, String note,
                            String issue, String issueMessage) {
    }

    /**
     * @param taxRatePercent  null when no GST rate is configured (no tax line is shown)
     * @param taxIncluded     true when menu prices already include GST (taxAmount is then 0)
     * @param taxIncludedAmount GST contained in inclusive prices, for information
     * @param packagingConfigured false when no packaging charge is configured
     */
    public record Charges(String subtotal, String discountAmount, String taxRatePercent, boolean taxIncluded,
                          String taxAmount, String taxIncludedAmount, boolean packagingConfigured, String packagingAmount,
                          String total, String currency) {
    }

    public record AppliedCoupon(String code, String description, String discountAmount, String name,
                                @Schema(description = "e.g. '10% off, up to ₹150'") String headline) {
    }

    @Schema(description = "A coupon the restaurant lists under Available offers. Customer-safe fields only.")
    public record CouponOffer(String code, String name, String description, String headline, String minOrderAmount,
                              @Schema(description = "The cart's item subtotal, for progress towards the minimum order") String cartSubtotal,
                              Instant validUntil, String pickupMethod,
                              @Schema(description = "True when it covers only some dishes") boolean selectedDishesOnly,
                              boolean eligible, @Schema(description = "Discount this cart would get (when eligible)") String discountAmount,
                              String reasonCode, String reason) {
    }

    public record Issue(String code, String message, Integer lineIndex) {
    }

    /**
     * @param checkoutReady true when every line is orderable, the minimum order is met and the
     *                      coupon (if any) applies
     */
    public record QuoteResponse(List<QuoteLine> lines, int itemCount, Charges charges, AppliedCoupon coupon,
                                String couponError, String couponErrorCode, List<Issue> issues, boolean checkoutReady) {
    }

    // ------------------------------------------------------------------ ordering options

    public record MethodOption(String code, String label, boolean available, String note) {
    }

    public record PickupSlot(Instant start, Instant end) {
    }

    /**
     * @param asapMinutes     preparation estimate for "as soon as possible"; null when not configured
     * @param schedulingAvailable "schedule for later" needs a slot interval and ordering hours
     */
    public record OrderingOptions(boolean acceptingOrders, boolean openNow, String closedReason,
                                  List<MethodOption> pickupMethods, List<MethodOption> paymentMethods,
                                  Integer asapMinutes, boolean schedulingAvailable, List<PickupSlot> slots,
                                  String minOrderAmount, String taxRatePercent, Boolean taxIncluded,
                                  String packagingChargeType, String packagingChargeValue, String currency) {
    }

    // ------------------------------------------------------------------ checkout

    public record PlaceOrderRequest(
            @NotEmpty(message = "Your cart is empty") @Size(max = 50) List<@Valid @NotNull CartLine> lines,
            @NotBlank(message = "Please enter your name") @Size(max = 120) String customerName,
            @Email(message = "Please enter a valid email address") @Size(max = 254) String email,
            @NotNull(message = "Please choose how you will collect your order") FulfilmentType fulfilmentType,
            VehicleType vehicleType,
            @Size(max = 20) String vehicleNumber,
            @Size(max = 100) String vehicleDescription,
            @Schema(description = "Start of the chosen pickup slot; null = as soon as possible") Instant scheduledFor,
            @NotNull(message = "Please choose how you will pay") OrderPaymentMethod paymentMethod,
            @Size(max = 200, message = "Kitchen note can be at most 200 characters") String kitchenNote,
            @Size(max = 30) String couponCode,
            @Schema(description = "The total the customer saw. Never used for pricing; a mismatch returns PRICE_CHANGED.")
            @NotNull @DecimalMin("0.00") @Digits(integer = 10, fraction = 2) BigDecimal expectedTotal) {
    }

    // ------------------------------------------------------------------ order views

    public record OrderLine(String name, String dietType, int quantity, String unitPrice, String lineTotal,
                            List<String> options, String note) {
    }

    public record PickupInfo(String method, String vehicleType, String vehicleNumber, String vehicleDescription,
                             Instant slotStart, Instant slotEnd, Instant customerArrivedAt, Instant handedOverAt,
                             String handedOverBy) {
    }

    /** state: DONE, CURRENT, PENDING or SKIPPED. */
    public record TimelineStep(String key, String label, String state, Instant at) {
    }

    public record PaymentRecord(String method, String status, String amount, Instant at, String collectedBy) {
    }

    /**
     * Customer's view of their own order.
     *
     * @param handoverCode the pickup code to show at the counter; only while the order can still be collected
     */
    public record CustomerOrder(long orderNumber, String status, String paymentStatus, String paymentMethod,
                                String fulfilmentType, String customerName, List<OrderLine> items, Charges charges,
                                String couponCode, String kitchenNote, Instant placedAt, Instant scheduledFor,
                                Instant estimatedReadyAt, Instant cancelledAt, String cancellationReason,
                                PickupInfo pickup, List<TimelineStep> timeline, String handoverCode,
                                boolean canCancel, boolean canNotifyArrival,
                                in.caffinogrand.api.payments.web.PaymentDtos.OrderPaymentInfo online) {
    }

    public record CancelRequest(@Size(max = 300) String reason) {
    }

    // ------------------------------------------------------------------ kitchen board

    public record BoardCard(long orderNumber, String status, String paymentStatus, String paymentMethod,
                            String fulfilmentType, String total, int itemCount, List<String> itemsPreview,
                            Instant placedAt, Instant scheduledFor, Instant estimatedReadyAt,
                            String vehicleNumber, Instant customerArrivedAt, Instant completedAt) {
    }

    public record Board(boolean acceptingOrders, List<BoardCard> orders) {
    }

    /** allowedActions: ACCEPT, START_PREPARING, MARK_READY, REJECT, COLLECT_CASH, HAND_OVER (filtered by permission). */
    public record StaffOrder(long orderNumber, String status, String paymentStatus, String paymentMethod,
                             String fulfilmentType, String customerName, String customerPhone, List<OrderLine> items,
                             Charges charges, String couponCode, String kitchenNote, Instant placedAt,
                             Instant scheduledFor, Instant estimatedReadyAt, Instant cancelledAt,
                             String cancellationReason, PickupInfo pickup, List<TimelineStep> timeline,
                             List<PaymentRecord> payments, List<String> allowedActions) {
    }

    public record RejectRequest(@NotBlank(message = "Please give a reason") @Size(max = 300) String reason) {
    }

    public record CashPaymentRequest(
            @NotNull @DecimalMin(value = "0.01") @Digits(integer = 10, fraction = 2) BigDecimal amount,
            @Schema(description = "CASH (default) or UPI_AT_COUNTER") String method) {
    }

    public record HandoverRequest(@NotBlank @Pattern(regexp = "^[0-9]{6}$", message = "Enter the 6-digit pickup code") String code) {
    }

    public record OrderingStatus(boolean acceptingOrders) {
    }
}
