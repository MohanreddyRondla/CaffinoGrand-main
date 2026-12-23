package in.caffinogrand.api.settings.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalTime;
import java.util.List;

/**
 * Admin settings API (Phase 10). An empty value is stored as NULL, which everywhere in the
 * application means "not supplied by the owner yet"; nothing is ever defaulted to an invented value.
 *
 * <p>Every change request carries the {@code version} the screen was loaded with. If someone else
 * saved in between, the change is refused (409 CONCURRENT_UPDATE) instead of silently overwriting
 * theirs.
 *
 * <p>No secret is part of any response or request: payment and messaging credentials live only in
 * the server environment.
 */
public final class AdminSettingsDtos {

    private static final String E164 = "^\\+[1-9][0-9]{7,14}$";
    private static final String MONEY = "^\\d{1,8}(\\.\\d{1,2})?$";

    private AdminSettingsDtos() {
    }

    // ------------------------------------------------------------------ view

    public record Profile(String name, String legalName, String gstin, String addressLine1, String addressLine2, String city,
                          String state, String postalCode, String phone, String whatsapp, String email,
                          String latitude, String longitude, String timezone, String currency) {
    }

    public record HoursWindow(
            @Schema(description = "ISO day: 1 = Monday … 7 = Sunday") @Min(1) @Max(7) int dayOfWeek,
            @NotNull LocalTime opensAt, @NotNull LocalTime closesAt,
            @Schema(description = "True when the window ends after midnight") boolean closesNextDay) {
    }

    public record Ordering(boolean acceptingOrders, boolean selfPickupEnabled, boolean driveInEnabled,
                           @Schema(description = "Always false: home delivery is not available") boolean deliveryEnabled,
                           Integer defaultPrepTimeMinutes, Integer pickupSlotIntervalMinutes, Integer maxScheduleDaysAhead,
                           String minOrderAmount) {
    }

    public record Charges(String taxRatePercent, Boolean pricesIncludeTax,
                          @Schema(allowableValues = {"NONE", "FLAT_PER_ORDER", "PER_ITEM"}) String packagingChargeType,
                          String packagingChargeValue) {
    }

    @Schema(description = "Payment switches and the provider's health. Credentials are never returned.")
    public record Payments(boolean onlinePaymentEnabled, boolean payAtPickupEnabled,
                           @Schema(description = "Always false: cash on delivery belongs to delivery, which is not available") boolean codEnabled,
                           @Schema(description = "RAZORPAY or NONE") String provider,
                           @Schema(description = "TEST, LIVE or null when no provider is configured") String mode,
                           @Schema(description = "True when the provider is configured on the server and switched on") boolean providerConfigured,
                           @Schema(description = "What customers can actually use at checkout right now") boolean onlinePaymentLive,
                           boolean livePaymentsApproved) {
    }

    public record TableBooking(boolean enabled, boolean openToCustomers, List<String> missing, Integer durationMinutes,
                               Integer maxGuests, Integer approvalAboveGuests, Integer advanceDays, long tables, long hoursWindows) {
    }

    public record PartyHall(boolean openToCustomers, List<String> missing, String hallName, Integer minGuests, Integer maxGuests,
                            long packages, long slots, String advanceType, String advanceValue, Integer holdHours) {
    }

    @Schema(description = "Which channels can deliver right now. A channel without an approved, configured provider is reported as not configured.")
    public record Channels(boolean inApp, boolean sms, String smsProvider, boolean email, boolean whatsapp) {
    }

    public record Policies(String refundPolicy, String termsText, String privacyPolicy) {
    }

    public record SettingsView(long version, boolean canEdit, Profile profile, List<HoursWindow> restaurantHours,
                               List<HoursWindow> orderingHours, Ordering ordering, Charges charges, Payments payments,
                               TableBooking tableBooking, PartyHall partyHall, Channels channels, Policies policies) {
    }

    // ------------------------------------------------------------------ changes

    public record ProfileRequest(
            @NotNull(message = "Reload the page and try again") Long version,
            @NotBlank(message = "Enter the restaurant name") @Size(max = 120, message = "Keep the name under 120 characters") String name,
            @Size(max = 200, message = "Keep the legal name under 200 characters") String legalName,
            @Pattern(regexp = "^$|^[0-9]{2}[A-Z0-9]{13}$", message = "A GSTIN has 15 characters: 2 digits, then 13 letters or digits") String gstin,
            @Size(max = 200, message = "Keep this under 200 characters") String addressLine1,
            @Size(max = 200, message = "Keep this under 200 characters") String addressLine2,
            @Size(max = 80, message = "Keep this under 80 characters") String city,
            @Size(max = 80, message = "Keep this under 80 characters") String state,
            @Pattern(regexp = "^$|^[1-9][0-9]{5}$", message = "Enter a 6-digit PIN code") String postalCode,
            @Pattern(regexp = "^$|" + E164, message = "Enter the number with the country code, e.g. +919876543210") String phone,
            @Pattern(regexp = "^$|" + E164, message = "Enter the number with the country code, e.g. +919876543210") String whatsapp,
            @Email(message = "Enter a valid email address") @Size(max = 254, message = "Keep the email under 254 characters") String email,
            @DecimalMin(value = "-90", message = "Latitude is between -90 and 90") @DecimalMax(value = "90", message = "Latitude is between -90 and 90") java.math.BigDecimal latitude,
            @DecimalMin(value = "-180", message = "Longitude is between -180 and 180") @DecimalMax(value = "180", message = "Longitude is between -180 and 180") java.math.BigDecimal longitude) {
    }

    public record HoursRequest(@NotNull(message = "Reload the page and try again") Long version,
                               @NotNull @Size(max = 28, message = "Too many opening windows") List<@Valid HoursWindow> windows) {
    }

    public record OrderingRequest(
            @NotNull(message = "Reload the page and try again") Long version,
            @NotNull Boolean acceptingOrders,
            @NotNull Boolean selfPickupEnabled,
            @NotNull Boolean driveInEnabled,
            @Min(value = 1, message = "Use at least 1 minute") @Max(value = 600, message = "Use 600 minutes or less") Integer defaultPrepTimeMinutes,
            @Min(value = 5, message = "Use at least 5 minutes") @Max(value = 240, message = "Use 240 minutes or less") Integer pickupSlotIntervalMinutes,
            @Min(value = 0, message = "Use 0 or more") @Max(value = 30, message = "Use 30 days or less") Integer maxScheduleDaysAhead,
            @Pattern(regexp = "^$|" + MONEY, message = "Enter an amount like 150 or 150.50") String minOrderAmount) {
    }

    public record ChargesRequest(
            @NotNull(message = "Reload the page and try again") Long version,
            @Pattern(regexp = "^$|^\\d{1,3}(\\.\\d{1,2})?$", message = "Enter a rate like 5 or 12.5") String taxRatePercent,
            Boolean pricesIncludeTax,
            @Pattern(regexp = "^$|NONE|FLAT_PER_ORDER|PER_ITEM", message = "Choose a packaging charge type") String packagingChargeType,
            @Pattern(regexp = "^$|" + MONEY, message = "Enter an amount like 10 or 10.50") String packagingChargeValue) {
    }

    public record PaymentsRequest(@NotNull(message = "Reload the page and try again") Long version,
                                  @NotNull Boolean onlinePaymentEnabled, @NotNull Boolean payAtPickupEnabled) {
    }

    public record PoliciesRequest(@NotNull(message = "Reload the page and try again") Long version,
                                  @Size(max = 20000, message = "Keep the text under 20,000 characters") String refundPolicy,
                                  @Size(max = 20000, message = "Keep the text under 20,000 characters") String termsText,
                                  @Size(max = 20000, message = "Keep the text under 20,000 characters") String privacyPolicy) {
    }
}
