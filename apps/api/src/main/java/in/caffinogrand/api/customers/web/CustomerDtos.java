package in.caffinogrand.api.customers.web;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public final class CustomerDtos {

    private CustomerDtos() {
    }

    /** Only the fields that are present are changed; an empty string clears a field. */
    public record UpdateProfileRequest(
            @Size(max = 120) String fullName,
            @Email @Size(max = 254) String email,
            @Size(max = 20) String vehicleNumber,
            @Size(max = 100) String vehicleDescription) {

        public List<String> changedFields() {
            List<String> f = new ArrayList<>();
            if (fullName != null) f.add("fullName");
            if (email != null) f.add("email");
            if (vehicleNumber != null) f.add("vehicleNumber");
            if (vehicleDescription != null) f.add("vehicleDescription");
            return f;
        }
    }

    public record AddressRequest(
            @Size(max = 40) String label,
            @NotBlank @Size(max = 200) String line1,
            @Size(max = 200) String line2,
            @Size(max = 120) String landmark,
            @NotBlank @Size(max = 80) String city,
            @NotBlank @Size(max = 80) String state,
            @NotBlank @Pattern(regexp = "[1-9][0-9]{5}", message = "Enter a 6-digit PIN code") String postalCode,
            boolean isDefault) {
    }

    public record AddressResponse(UUID id, String label, String line1, String line2, String landmark, String city,
                                  String state, String postalCode, boolean isDefault) {
    }

    /** Order history row. Amounts are decimal strings. */
    public record OrderSummary(long orderNumber, String status, String paymentStatus, String paymentMethod,
                               String fulfilmentType, String totalAmount, String currency, int itemCount,
                               List<String> itemsPreview, java.time.Instant placedAt, java.time.Instant scheduledFor) {
    }

    public record TableBookingSummary(long bookingNumber, String status, java.time.Instant startsAt, int partySize,
                                      String seatingPreference, String occasion) {
    }

    public record HallEnquirySummary(long enquiryNumber, String status, String eventType, java.time.LocalDate eventDate,
                                     String slotLabel, int guestCount, String quotedAmount, String advancePaidAmount,
                                     String currency) {
    }

    public record BookingHistory(List<TableBookingSummary> tableBookings, List<HallEnquirySummary> partyHallEnquiries) {
    }

    /** channel: WHATSAPP | SMS | EMAIL; category: ORDER_UPDATES | BOOKING_UPDATES | MARKETING. */
    public record NotificationPreferenceDto(@NotBlank String channel, @NotBlank String category, boolean enabled) {
    }
}
