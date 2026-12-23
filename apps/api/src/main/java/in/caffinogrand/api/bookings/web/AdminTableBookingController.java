package in.caffinogrand.api.bookings.web;

import in.caffinogrand.api.bookings.service.BookingSetupService;
import in.caffinogrand.api.bookings.service.StaffBookingService;
import in.caffinogrand.api.bookings.web.BookingDtos.AdminBookingList;
import in.caffinogrand.api.bookings.web.BookingDtos.AdminBookingRow;
import in.caffinogrand.api.bookings.web.BookingDtos.BookingSettings;
import in.caffinogrand.api.bookings.web.BookingDtos.HoursRequest;
import in.caffinogrand.api.bookings.web.BookingDtos.ReasonRequest;
import in.caffinogrand.api.bookings.web.BookingDtos.Setup;
import in.caffinogrand.api.bookings.web.BookingDtos.StaffBookingRequest;
import in.caffinogrand.api.bookings.web.BookingDtos.StaffSlots;
import in.caffinogrand.api.bookings.web.BookingDtos.TableRequest;
import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
@Tag(name = "Admin – Table bookings", description = "Bookings list, approvals, seating, walk-in and phone bookings "
        + "(table_bookings.view / table_bookings.manage), tables (tables.manage) and booking rules and hours (settings.manage). "
        + "Kitchen staff have none of these permissions.")
public class AdminTableBookingController {

    private final StaffBookingService bookings;
    private final BookingSetupService setup;

    public AdminTableBookingController(StaffBookingService bookings, BookingSetupService setup) {
        this.bookings = bookings;
        this.setup = setup;
    }

    @GetMapping("/table-bookings")
    @PreAuthorize("hasAuthority('table_bookings.view')")
    @Operation(summary = "Bookings for today, tomorrow, this week, or all awaiting approval, with slot capacity")
    public ApiResponse<AdminBookingList> list(@RequestParam(defaultValue = "today") String range) {
        return ApiResponse.ok(bookings.list(CurrentUser.requireStaff(), range));
    }

    @GetMapping("/table-bookings/slots")
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Free slots on a date for a phone booking")
    public ApiResponse<StaffSlots> slots(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                         @RequestParam int guests, @RequestParam(required = false) String seating) {
        return ApiResponse.ok(bookings.slots(date, guests, seating));
    }

    @GetMapping("/table-bookings/{bookingNumber}")
    @PreAuthorize("hasAuthority('table_bookings.view')")
    @Operation(summary = "One booking with its tables, history and the actions allowed now")
    public ApiResponse<AdminBookingRow> detail(@PathVariable long bookingNumber) {
        return ApiResponse.ok(bookings.detail(CurrentUser.requireStaff(), bookingNumber));
    }

    @PostMapping("/table-bookings")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Record a walk-in (seated now) or a phone booking (a listed slot); tables are allocated automatically")
    public ApiResponse<AdminBookingRow> create(@Valid @RequestBody StaffBookingRequest request) {
        return ApiResponse.ok(bookings.create(CurrentUser.requireStaff(), request));
    }

    @PostMapping("/table-bookings/{bookingNumber}/approve")
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Approve a booking that needs approval (allocates tables; 409 when none are free)")
    public ApiResponse<AdminBookingRow> approve(@PathVariable long bookingNumber) {
        return ApiResponse.ok(bookings.approve(CurrentUser.requireStaff(), bookingNumber));
    }

    @PostMapping("/table-bookings/{bookingNumber}/decline")
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Decline a booking that needs approval (reason required)")
    public ApiResponse<AdminBookingRow> decline(@PathVariable long bookingNumber, @Valid @RequestBody ReasonRequest request) {
        return ApiResponse.ok(bookings.decline(CurrentUser.requireStaff(), bookingNumber, request.reason()));
    }

    @PostMapping("/table-bookings/{bookingNumber}/seat")
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Seat the guests of a confirmed booking")
    public ApiResponse<AdminBookingRow> seat(@PathVariable long bookingNumber) {
        return ApiResponse.ok(bookings.seat(CurrentUser.requireStaff(), bookingNumber));
    }

    @PostMapping("/table-bookings/{bookingNumber}/complete")
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Guests have left: complete the booking and free its tables")
    public ApiResponse<AdminBookingRow> complete(@PathVariable long bookingNumber) {
        return ApiResponse.ok(bookings.complete(CurrentUser.requireStaff(), bookingNumber));
    }

    @PostMapping("/table-bookings/{bookingNumber}/no-show")
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Mark a confirmed booking as a no-show (after its start time plus any grace period)")
    public ApiResponse<AdminBookingRow> noShow(@PathVariable long bookingNumber) {
        return ApiResponse.ok(bookings.noShow(CurrentUser.requireStaff(), bookingNumber));
    }

    @PostMapping("/table-bookings/{bookingNumber}/cancel")
    @PreAuthorize("hasAuthority('table_bookings.manage')")
    @Operation(summary = "Cancel a pending or confirmed booking (reason required)")
    public ApiResponse<AdminBookingRow> cancel(@PathVariable long bookingNumber, @Valid @RequestBody ReasonRequest request) {
        return ApiResponse.ok(bookings.cancel(CurrentUser.requireStaff(), bookingNumber, request.reason()));
    }

    // ------------------------------------------------------------------ setup

    @GetMapping("/table-booking/setup")
    @PreAuthorize("hasAuthority('table_bookings.view')")
    @Operation(summary = "Booking rules, hours, tables and what is still missing before online booking opens")
    public ApiResponse<Setup> getSetup() {
        return ApiResponse.ok(setup.get(CurrentUser.requireStaff()));
    }

    @PutMapping("/table-booking/settings")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Save the booking rules (empty = not set)")
    public ApiResponse<Setup> saveSettings(@Valid @RequestBody BookingSettings request) {
        return ApiResponse.ok(setup.updateSettings(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/table-booking/hours")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Replace the table booking hours")
    public ApiResponse<Setup> saveHours(@Valid @RequestBody HoursRequest request) {
        return ApiResponse.ok(setup.replaceHours(CurrentUser.requireStaff(), request.windows()));
    }

    @PostMapping("/table-booking/tables")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('tables.manage')")
    @Operation(summary = "Add a table")
    public ApiResponse<Setup> addTable(@Valid @RequestBody TableRequest request) {
        return ApiResponse.ok(setup.saveTable(CurrentUser.requireStaff(), null, request));
    }

    @DeleteMapping("/table-booking/tables/{id}")
    @PreAuthorize("hasAuthority('tables.manage')")
    @Operation(summary = "Delete a table that was never used by a booking (409 TABLE_HAS_HISTORY otherwise: switch it off instead)")
    public ApiResponse<Setup> deleteTable(@PathVariable UUID id) {
        return ApiResponse.ok(setup.deleteTable(CurrentUser.requireStaff(), id));
    }

    @PutMapping("/table-booking/tables/{id}")
    @PreAuthorize("hasAuthority('tables.manage')")
    @Operation(summary = "Edit a table, or switch it off (refused while it has upcoming confirmed bookings)")
    public ApiResponse<Setup> updateTable(@PathVariable UUID id, @Valid @RequestBody TableRequest request) {
        return ApiResponse.ok(setup.saveTable(CurrentUser.requireStaff(), id, request));
    }
}
