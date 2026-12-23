package in.caffinogrand.api.partyhall.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/** Party hall enquiry API (Phase 8). Amounts are decimal strings in responses; dates are restaurant-local. */
public final class HallDtos {

    private HallDtos() {
    }

    // ------------------------------------------------------------------ public

    public record PackageDto(UUID id, String name, String description, List<String> inclusions, String pricePerPerson,
                             Integer minGuests, boolean active, int sortOrder) {
    }

    public record WeeklySlot(@Min(1) @Max(7) int dayOfWeek, @NotNull LocalTime opensAt, @NotNull LocalTime closesAt, boolean closesNextDay) {
    }

    @Schema(description = "What the Party Hall page needs. When open is false only the hall name is published.")
    public record HallInfo(boolean open, String name, String description, Integer minGuests, Integer maxGuests,
                           List<PackageDto> packages, List<WeeklySlot> slots, Integer minNoticeDays, LocalDate earliestDate,
                           String advanceType, String advanceValue, String cancellationPolicy) {
    }

    public record HallSlot(Instant startsAt, Instant endsAt, boolean available) {
    }

    public record DateSlots(LocalDate date, List<HallSlot> slots) {
    }

    // ------------------------------------------------------------------ customer

    public record EnquiryRequest(
            @NotBlank @Pattern(regexp = "BIRTHDAY|ANNIVERSARY|CORPORATE|FAMILY_FUNCTION|OTHER", message = "Choose an event type") String eventType,
            @NotNull(message = "Choose a time slot") Instant startsAt,
            @Min(value = 1, message = "At least 1 guest") @Max(value = 100000) int guestCount,
            UUID packageId,
            @DecimalMin(value = "0", message = "Budget cannot be negative") @DecimalMax("10000000") @Digits(integer = 10, fraction = 2) BigDecimal budgetPerPerson,
            @NotBlank(message = "Please enter your name") @Size(max = 120) String contactName,
            @Size(max = 254) String contactEmail,
            @Size(max = 1000, message = "Keep requirements under 1000 characters") String requirements) {
    }

    public record TimelineEntry(String status, Instant at, String note) {
    }

    public record Quotation(String quotedAmount, String advanceRequired, String advancePaid, String note, Instant sentAt,
                            Instant holdExpiresAt) {
    }

    public record CustomerEnquiry(
            long enquiryNumber, String status, String eventType, LocalDate eventDate, Instant startsAt, Instant endsAt,
            int guestCount, String packageName, String packagePricePerPerson, String estimate, String budgetPerPerson,
            String contactName, String contactPhone, String contactEmail, String requirements, Quotation quotation,
            String lostReason, String cancellationPolicy, boolean canWithdraw, List<TimelineEntry> timeline,
            in.caffinogrand.api.payments.web.PaymentDtos.HallOnlinePayment online,
            List<in.caffinogrand.api.payments.web.PaymentDtos.HallPaymentLine> payments) {
    }

    // ------------------------------------------------------------------ staff

    public record Requirement(String code, String message) {
    }

    @Schema(description = "stage groups statuses as in the design: NEW, QUOTED (incl. held), CONFIRMED, COMPLETED, LOST")
    public record EnquiryRow(long enquiryNumber, String status, String stage, String eventType, String contactName, String contactPhone,
                             LocalDate eventDate, Instant startsAt, Instant endsAt, int guestCount, Instant holdExpiresAt,
                             String quotedAmount, String advanceRequired, String advancePaid) {
    }

    public record Counts(int all, int fresh, int quoted, int confirmed, int lost, int confirmedThisMonth) {
    }

    public record EnquiryList(String filter, boolean open, List<Requirement> missing, Counts counts, List<EnquiryRow> enquiries) {
    }

    public record PaymentRecord(UUID id, String kind, String method, String status, String amount, String reference,
                                Instant receivedAt, String recordedBy, String note, Instant voidedAt, String voidReason,
                                String refundedAmount, UUID onlinePaymentId) {
    }

    public record Conflict(long enquiryNumber, String status, String contactName, Instant holdExpiresAt) {
    }

    public record StaffEnquiry(
            long enquiryNumber, String status, String stage, String source, String eventType, LocalDate eventDate,
            Instant startsAt, Instant endsAt, int guestCount, String packageName, String packagePricePerPerson, String estimate,
            String budgetPerPerson, String contactName, String contactPhone, String contactEmail, String requirements,
            String internalNote, Quotation quotation, String suggestedAdvanceRule, Integer holdHours, String lostReason,
            String cancellationReason, Instant createdAt, List<PaymentRecord> payments, List<Conflict> conflicts,
            List<TimelineEntry> timeline, List<String> allowedActions,
            in.caffinogrand.api.payments.web.PaymentDtos.HallAttemptInProgress onlineInProgress) {
    }

    public record NoteRequest(@Size(max = 2000) String note) {
    }

    public record QuoteRequest(
            @NotNull(message = "Enter the quoted total") @DecimalMin(value = "0.01", message = "The total must be more than 0")
            @DecimalMax("100000000") @Digits(integer = 10, fraction = 2, message = "Use at most 2 decimals") BigDecimal quotedAmount,
            @NotNull(message = "Enter the advance required (0 if none)") @DecimalMin(value = "0", message = "Cannot be negative")
            @Digits(integer = 10, fraction = 2, message = "Use at most 2 decimals") BigDecimal advanceRequiredAmount,
            @Size(max = 1000) String note) {
    }

    public record ReasonRequest(@NotBlank(message = "Please give a reason") @Size(max = 300) String reason) {
    }

    public record PaymentRequest(
            @NotBlank @Pattern(regexp = "ADVANCE|BALANCE", message = "Choose advance or balance") String kind,
            @NotBlank @Pattern(regexp = "CASH|UPI_MANUAL|BANK_TRANSFER|CARD_AT_COUNTER", message = "Choose how it was paid") String method,
            @NotNull(message = "Enter the amount") @DecimalMin(value = "0.01", message = "The amount must be more than 0")
            @Digits(integer = 10, fraction = 2, message = "Use at most 2 decimals") BigDecimal amount,
            @Size(max = 100) String reference,
            @Size(max = 300) String note) {
    }

    // ------------------------------------------------------------------ setup (owner)

    public record HallSettings(
            @Size(max = 4000) String description,
            @Min(1) @Max(100000) Integer minGuests,
            @Min(1) @Max(100000) Integer maxGuests,
            @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal basePrice,
            @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal pricePerPerson) {
    }

    public record HallRulesDto(
            @Pattern(regexp = "PERCENT|FIXED", message = "Choose percent or fixed") String advanceType,
            @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal advanceValue,
            @Min(0) @Max(3650) Integer minNoticeDays,
            @Min(value = 1, message = "A hold must last at least 1 hour") @Max(8760) Integer holdHours,
            @Size(max = 4000) String cancellationPolicy) {
    }

    public record HoursRequest(@NotNull @Size(max = 70) List<@Valid @NotNull WeeklySlot> windows) {
    }

    public record PackageRequest(
            @NotBlank(message = "Enter a package name") @Size(max = 120) String name,
            @Size(max = 2000) String description,
            @Size(max = 2000) String inclusions,
            @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal pricePerPerson,
            @Min(1) @Max(100000) Integer minGuests,
            boolean active,
            @Min(0) @Max(10000) int sortOrder) {
    }

    public record HallSetup(boolean open, List<Requirement> missing, String hallName, HallSettings hall, HallRulesDto rules,
                            List<WeeklySlot> hours, List<PackageDto> packages, boolean canEdit) {
    }
}
