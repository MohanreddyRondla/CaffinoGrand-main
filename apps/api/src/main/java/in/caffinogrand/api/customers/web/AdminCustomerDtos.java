package in.caffinogrand.api.customers.web;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Admin customer directory (Phase 10). Read-only: the domain has no rule for suspending, deleting or
 * editing a customer, so none is offered. Money is a decimal string. No OTP, session, card or
 * payment-provider data is ever part of these responses.
 */
public final class AdminCustomerDtos {

    private AdminCustomerDtos() {
    }

    public record CustomerRow(
            UUID id, String name,
            @Schema(description = "Mobile number verified by OTP (E.164)") String phone,
            Instant registeredAt, long orders, long tableBookings, long hallEnquiries,
            @Schema(description = "Latest order, booking, enquiry or sign-in; null when there is none") Instant lastActivityAt,
            @Schema(description = "Money received on the customer's food orders, less refunds") String totalSpent) {
    }

    public record CustomerPage(List<CustomerRow> customers, int page, int size, int totalPages, long total) {
    }

    public record Address(String label, String line1, String line2, String landmark, String city, String state, String postalCode,
                          boolean isDefault) {
    }

    public record CustomerDetail(
            UUID id, String name, String phone, Instant phoneVerifiedAt, String email,
            @Schema(allowableValues = {"ACTIVE", "DISABLED", "LOCKED"}) String status,
            Instant registeredAt, Instant lastSignInAt, String vehicleNumber, String vehicleDescription,
            long orders, long tableBookings, long hallEnquiries, Instant lastActivityAt, String totalSpent,
            List<Address> addresses) {
    }

    public record OrderRow(long orderNumber, Instant placedAt, String status, String fulfilmentType, String total,
                           String paymentStatus, String paymentMethod) {
    }

    public record TableBookingRow(long bookingNumber, Instant startsAt, int partySize, String status, String source) {
    }

    public record HallEnquiryRow(long enquiryNumber, LocalDate eventDate, String eventType, int guestCount, String status,
                                 String quotedAmount, String advancePaid, Instant createdAt) {
    }

    @Schema(description = "A payment for staff eyes: what it was for, how much, how and its state. No provider identifiers.")
    public record PaymentRow(
            @Schema(allowableValues = {"ORDER", "PARTY_HALL"}) String kind,
            @Schema(description = "Order number or enquiry number") long reference,
            String purpose, String method, String status, String amount, String refunded, Instant at) {
    }

    public record HistoryPage<T>(List<T> rows, int page, int size, int totalPages, long total) {
    }
}
