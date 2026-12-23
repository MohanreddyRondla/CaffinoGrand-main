package in.caffinogrand.api.bookings.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/** Table booking API (Phase 7). Times are ISO-8601 instants; dates are restaurant-local (Asia/Kolkata). */
public final class BookingDtos {

    private BookingDtos() {
    }

    // ------------------------------------------------------------------ public

    @Schema(description = "What the Book a Table page needs. When open is false nothing else is published.")
    public record BookingInfo(
            boolean open,
            List<LocalDate> dates,
            Integer maxGuests,
            @Schema(description = "Groups above this size need approval; null when no approval rule is set")
            Integer approvalAboveGuests,
            List<String> seatingAreas,
            Integer slotLengthMinutes,
            String cancellationPolicy,
            Integer cancellationCutoffMinutes,
            @Schema(description = "What the configured tables can seat; null when online booking is not open")
            Seating seating) {
    }

    @Schema(description = "A summary of the active tables, taken from the restaurant's own table setup. No table codes or ids.")
    public record Seating(
            @Schema(description = "Active tables that can be booked") int tables,
            @Schema(description = "Seats at the largest single table") int largestTable,
            @Schema(description = "Largest group one booking can seat (joined tables included), never above the maximum guests per booking") int largestGroup) {
    }

    @Schema(description = "One seating the restaurant can offer for the group at that time")
    public record SeatingOption(String seatingArea, int tables, int seats, boolean combined) {
    }

    @Schema(description = "status: AVAILABLE, NEEDS_APPROVAL or FULL")
    public record Slot(Instant startsAt, Instant endsAt, String status, List<SeatingOption> options) {
    }

    public record Availability(LocalDate date, int partySize, String seatingArea,
                               @Schema(description = "True when the group is above the maximum table booking size")
                               boolean partyHallSuggested,
                               @Schema(description = "False when no active table, or set of joinable tables, could seat this group at any time "
                                       + "(in the chosen seating area, when one is chosen): the group size or the area must change")
                               boolean seatable,
                               List<Slot> slots) {
    }

    // ------------------------------------------------------------------ customer

    public record CreateBookingRequest(
            @NotNull Instant startsAt,
            @Min(value = 1, message = "At least 1 guest") @Max(value = 1000, message = "Too many guests") int partySize,
            @Size(max = 60) String seatingArea,
            @NotBlank(message = "Please enter your name") @Size(max = 120) String guestName,
            @Size(max = 60) String occasion,
            @Size(max = 300, message = "Keep the request under 300 characters") String specialRequest) {
    }

    public record TimelineEntry(String status, Instant at, String note) {
    }

    public record Venue(String name, String address, String phone, Double latitude, Double longitude) {
    }

    @Schema(description = "Whether the customer can cancel online, until when, and the restaurant's policy text")
    public record Cancellation(boolean allowed, Instant deadline, String policy) {
    }

    public record CustomerBooking(
            long bookingNumber, String status, Instant startsAt, Instant endsAt, int partySize,
            String seatingArea, String occasion, String specialRequest, String guestName, String guestPhone,
            int tableCount, boolean combinedTables, String declinedReason, Instant cancelledAt, String cancellationReason,
            Cancellation cancellation, Venue venue, List<TimelineEntry> timeline) {
    }

    public record CancelRequest(@Size(max = 300) String reason) {
    }

    // ------------------------------------------------------------------ staff

    public record AdminBookingRow(
            long bookingNumber, String status, String source, Instant startsAt, Instant endsAt,
            String guestName, String guestPhone, int partySize, String seatingPreference, List<String> tables,
            String occasion, String specialRequest, boolean requiresApproval, String declinedReason,
            String cancellationReason, List<TimelineEntry> timeline, List<String> allowedActions) {
    }

    public record Counts(int bookings, int awaitingApproval, int guests) {
    }

    public record SlotLoad(Instant startsAt, int tablesInUse) {
    }

    public record SlotCapacity(LocalDate date, int totalTables, List<SlotLoad> slots) {
    }

    public record AdminBookingList(
            String range, LocalDate from, LocalDate to, boolean onlineOpen, List<Requirement> missing,
            Counts counts, List<AdminBookingRow> bookings, SlotCapacity capacity,
            @Schema(description = "Slots staff can book by phone, per date, for the walk-in / phone drawer")
            List<LocalDate> bookableDates, List<String> seatingAreas) {
    }

    @Schema(description = "source PHONE needs startsAt (a slot); WALK_IN seats the guests now")
    public record StaffBookingRequest(
            @NotBlank @Pattern(regexp = "PHONE|WALK_IN", message = "Choose phone or walk-in") String source,
            @NotBlank(message = "Please enter the guest's name") @Size(max = 120) String guestName,
            @NotBlank(message = "Please enter a mobile number") @Size(max = 20) String phone,
            Instant startsAt,
            @Min(value = 1, message = "At least 1 guest") @Max(value = 1000) int partySize,
            @Size(max = 60) String seatingArea,
            @Size(max = 60) String occasion,
            @Size(max = 300) String specialRequest) {
    }

    public record StaffSlots(LocalDate date, int partySize, List<Slot> slots) {
    }

    public record ReasonRequest(@NotBlank(message = "Please give a reason") @Size(max = 300) String reason) {
    }

    // ------------------------------------------------------------------ setup

    public record Requirement(String code, String message) {
    }

    @Schema(description = "Booking rules. Every value is optional in storage; null means not set (never a default).")
    public record BookingSettings(
            boolean enabled,
            @Min(value = 1, message = "Slot length must be at least 1 minute") @Max(value = 1440) Integer durationMinutes,
            @Min(value = 0, message = "Turnover time cannot be negative") @Max(value = 1440) Integer turnoverBufferMinutes,
            @Min(value = 0, message = "Cannot be negative") @Max(value = 365) Integer advanceDays,
            @Min(value = 1, message = "Must be at least 1") @Max(value = 1000) Integer maxGuests,
            @Min(value = 1, message = "Must be at least 1") @Max(value = 1000) Integer approvalAboveGuests,
            @Min(value = 0, message = "Cannot be negative") @Max(value = 1440) Integer gracePeriodMinutes,
            @Min(value = 0, message = "Cannot be negative") @Max(value = 43200) Integer cancellationCutoffMinutes,
            @Size(max = 2000) String cancellationPolicy) {
    }

    public record HoursWindow(
            @Min(1) @Max(7) int dayOfWeek,
            @NotNull LocalTime opensAt,
            @NotNull LocalTime closesAt,
            boolean closesNextDay) {
    }

    public record HoursRequest(@NotNull @Size(max = 70) List<@Valid @NotNull HoursWindow> windows) {
    }

    public record TableDto(UUID id, String code, String seatingArea, int minCapacity, int maxCapacity,
                           boolean combinable, boolean active, int sortOrder) {
    }

    public record TableRequest(
            @NotBlank(message = "Enter a table code") @Pattern(regexp = "^[A-Za-z0-9][A-Za-z0-9 -]{0,19}$",
                    message = "Use up to 20 letters, digits, spaces or '-'") String code,
            @Size(max = 60) String seatingArea,
            @Min(value = 1, message = "Minimum seats must be at least 1") @Max(100) int minCapacity,
            @Min(value = 1, message = "Seats must be at least 1") @Max(100) int maxCapacity,
            boolean combinable,
            boolean active,
            @Min(0) @Max(10000) int sortOrder) {
    }

    public record Setup(boolean open, List<Requirement> missing, BookingSettings settings, List<HoursWindow> hours,
                        List<TableDto> tables, boolean canEditSettings, boolean canEditTables) {
    }
}
