package in.caffinogrand.api.analytics.web;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Reports and dashboard figures (Phase 10). Every number is aggregated in the database from the
 * order, booking, enquiry, payment and refund tables. Money is a decimal string. The definitions are
 * written on each field and in docs/REPORTS.md; they are the same wherever a figure appears.
 */
public final class ReportDtos {

    private ReportDtos() {
    }

    @Schema(description = "The dates the report covers, in the restaurant's time zone (both days included)")
    public record Period(@Schema(allowableValues = {"TODAY", "YESTERDAY", "LAST_7_DAYS", "LAST_30_DAYS", "CUSTOM"}) String range,
                         LocalDate from, LocalDate to, int days, String timezone) {
    }

    public record Breakdown(String key, long count, String amount) {
    }

    public record DailySales(LocalDate date, long orders, String netSales, String collected, String refunds) {
    }

    public record SalesReport(
            @Schema(description = "Orders placed in the period, including ones later cancelled or rejected") long orders,
            @Schema(description = "Orders placed in the period that were not cancelled or rejected") long billedOrders,
            @Schema(description = "Value of billed orders before discounts: items + GST + packaging") String grossSales,
            @Schema(description = "Coupon discounts on billed orders") String discounts,
            @Schema(description = "Gross sales less discounts: what billed orders came to. Not the same as money received.") String netSales,
            @Schema(description = "Money actually received for food orders in the period (payments captured in the period)") String collected,
            @Schema(description = "Refunds completed in the period for food orders") String refunds,
            @Schema(description = "Collected less refunds") String netCollected,
            @Schema(description = "Net sales divided by billed orders; null when there are none") String averageOrderValue,
            @Schema(description = "Billed orders by pickup type") List<Breakdown> byOrderType,
            @Schema(description = "Money received by payment method") List<Breakdown> byPaymentMethod,
            List<DailySales> daily) {
    }

    public record DishSales(String name, String category, long quantity, String sales) {
    }

    public record StatusCount(String status, long count) {
    }

    public record OrderReport(long orders, long completed, long cancelled, long rejected, long inProgress,
                              List<StatusCount> byStatus, List<Breakdown> byPickupType, String averageOrderValue,
                              @Schema(description = "Top dishes by quantity on billed orders") List<DishSales> popularDishes) {
    }

    public record UnsoldDish(String name, String category, boolean available) {
    }

    public record MenuReport(List<DishSales> bestSellers, long itemsSold, List<Breakdown> byCategory,
                             @Schema(description = "Dishes on the menu with no sale in the period (first 50)") List<UnsoldDish> noSales,
                             long noSalesTotal) {
    }

    public record BookingDay(LocalDate date, long bookings, long guests) {
    }

    public record TableBookingReport(
            @Schema(description = "Bookings whose date falls in the period") long bookings,
            long pendingApproval, long confirmed, long seated, long completed, long cancelled, long declined, long noShow,
            @Schema(description = "Guests on confirmed, seated and completed bookings") long guests,
            @Schema(description = "Guests on seated and completed bookings") long guestsServed,
            List<BookingDay> daily) {
    }

    public record PartyHallReport(
            @Schema(description = "Enquiries received in the period") long enquiries,
            long newEnquiries, long quotationsSent, long datesHeld, long confirmed, long completed, long lost,
            @Schema(description = "Party hall payments received in the period, less refunds") String received,
            @Schema(description = "Quoted amount not yet received on confirmed events, as of now (not limited to the period)") String outstanding,
            long outstandingEvents) {
    }

    public record Reconciliation(Instant lastRunAt, Long lastRunIssues, Boolean providerReachable,
                                 @Schema(description = "Reconciliation runs in the period that reported issues") long runsWithIssues) {
    }

    public record PaymentReport(long successful, String successfulAmount, long failed, long pending,
                                long refunds, String refundAmount, long refundsPending, long refundsFailed,
                                @Schema(description = "Money received by method, including party hall payments recorded by staff") List<Breakdown> byMethod,
                                Reconciliation reconciliation) {
    }

    public record Reports(Period period, SalesReport sales, OrderReport orders, MenuReport menu, TableBookingReport tableBookings,
                          PartyHallReport partyHall,
                          @Schema(description = "Null for staff without payments.view") PaymentReport payments) {
    }

    // ------------------------------------------------------------------ dashboard

    public record DashboardOrder(long orderNumber, String status, String fulfilmentType, String total, String paymentStatus,
                                 int itemCount, Instant placedAt) {
    }

    public record DashboardBooking(long bookingNumber, Instant startsAt, int partySize, String status, String guestName) {
    }

    public record DashboardEnquiry(long enquiryNumber, LocalDate eventDate, String eventType, int guestCount, String status,
                                   Instant createdAt) {
    }

    @Schema(description = "Today's figures for the admin overview. A section the staff member may not see is null, never zero.")
    public record Dashboard(
            LocalDate businessDate, String timezone, Instant generatedAt,
            @Schema(description = "Orders placed today, excluding cancelled and rejected ones") Long ordersToday,
            @Schema(description = "Of those, still in progress (new, accepted, preparing or ready)") Long activeOrders,
            @Schema(description = "Money received today for orders and party hall, less refunds completed today") String revenueToday,
            String collectedToday, String refundedToday,
            @Schema(description = "Bookings for today that are confirmed, seated, completed or awaiting approval") Long tableBookingsToday,
            Long bookingsAwaitingApproval, Long guestsToday,
            @Schema(description = "Enquiries that are new, quoted or holding a date") Long openHallEnquiries,
            List<DashboardOrder> liveOrders, List<DashboardBooking> todaysBookings, List<DashboardEnquiry> hallEnquiries) {
    }
}
