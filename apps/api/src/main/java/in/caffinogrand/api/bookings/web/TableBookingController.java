package in.caffinogrand.api.bookings.web;

import in.caffinogrand.api.bookings.service.TableBookingService;
import in.caffinogrand.api.bookings.web.BookingDtos.Availability;
import in.caffinogrand.api.bookings.web.BookingDtos.BookingInfo;
import in.caffinogrand.api.bookings.web.BookingDtos.CancelRequest;
import in.caffinogrand.api.bookings.web.BookingDtos.CreateBookingRequest;
import in.caffinogrand.api.bookings.web.BookingDtos.CustomerBooking;
import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@Tag(name = "Table booking", description = "Public availability and the logged-in customer's own table bookings. "
        + "Nothing is published until the restaurant has configured hours, tables and booking rules.")
public class TableBookingController {

    private final TableBookingService service;

    public TableBookingController(TableBookingService service) {
        this.service = service;
    }

    @GetMapping("/api/v1/public/table-booking")
    @Operation(summary = "Whether online table booking is open, the bookable dates, group limits and seating areas")
    public ApiResponse<BookingInfo> info() {
        return ApiResponse.ok(service.info());
    }

    @GetMapping("/api/v1/public/table-booking/availability")
    @Operation(summary = "Time slots on a date for a group",
            description = "Each slot is AVAILABLE, NEEDS_APPROVAL or FULL and lists the seatings the restaurant can offer "
                    + "(one table, or joinable tables for larger groups). Groups above the maximum get partyHallSuggested = true.")
    public ApiResponse<Availability> availability(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam int guests,
            @Parameter(description = "Seating area name, or omit for no preference") @RequestParam(required = false) String seating) {
        return ApiResponse.ok(service.availability(date, guests, seating));
    }

    @PostMapping("/api/v1/customers/me/table-bookings")
    @Operation(summary = "Book a table",
            description = "The guest phone is the customer's verified login number. Returns 201 for a new booking, or 200 with "
                    + "the existing booking when the same request is repeated. Tables are locked while allocating.")
    public ResponseEntity<ApiResponse<CustomerBooking>> create(@Valid @RequestBody CreateBookingRequest request) {
        AuthPrincipal me = CurrentUser.requireCustomer();
        TableBookingService.Result result = service.createOnline(me, request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(ApiResponse.ok(service.get(me, result.bookingNumber())));
    }

    @GetMapping("/api/v1/customers/me/table-bookings/{bookingNumber}")
    @Operation(summary = "One of my table bookings (own bookings only)")
    public ApiResponse<CustomerBooking> detail(@PathVariable long bookingNumber) {
        return ApiResponse.ok(service.get(CurrentUser.requireCustomer(), bookingNumber));
    }

    @PostMapping("/api/v1/customers/me/table-bookings/{bookingNumber}/cancel")
    @Operation(summary = "Cancel my booking (only when the restaurant has set a cancellation cutoff, and before it)")
    public ApiResponse<CustomerBooking> cancel(@PathVariable long bookingNumber, @Valid @RequestBody(required = false) CancelRequest request) {
        return ApiResponse.ok(service.cancel(CurrentUser.requireCustomer(), bookingNumber, request == null ? null : request.reason()));
    }
}
