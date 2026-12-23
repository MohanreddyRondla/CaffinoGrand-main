package in.caffinogrand.api.customers.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.customers.service.CustomerAdminService;
import in.caffinogrand.api.customers.service.CustomerAdminService.Filter;
import in.caffinogrand.api.customers.service.CustomerAdminService.Sort;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.CustomerDetail;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.CustomerPage;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.HallEnquiryRow;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.HistoryPage;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.OrderRow;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.PaymentRow;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.TableBookingRow;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Locale;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/customers")
@Tag(name = "Admin – Customers", description = "Read-only customer directory and history (customers.view: Owner and Manager). "
        + "CSV export needs customers.export (Owner). Kitchen staff have neither.")
public class AdminCustomerController {

    private final CustomerAdminService customers;
    private final Clock clock;

    public AdminCustomerController(CustomerAdminService customers, Clock clock) {
        this.customers = customers;
        this.clock = clock;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('customers.view')")
    @Operation(summary = "Customers, searched by name or mobile number, filtered, sorted and paged on the server")
    public ApiResponse<CustomerPage> list(
            @RequestParam(required = false) @Parameter(description = "Name, or at least three digits of the mobile number") String q,
            @RequestParam(defaultValue = "ALL") @Parameter(description = "ALL, ORDERED, BOOKED or NO_ACTIVITY") String filter,
            @RequestParam(defaultValue = "REGISTERED") @Parameter(description = "REGISTERED, NAME, ORDERS, SPENT or LAST_ACTIVITY") String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        if (q != null && q.length() > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "QUERY_TOO_LONG", "Search text is too long.");
        }
        Filter f;
        Sort s;
        try {
            f = Filter.valueOf(filter.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FILTER", "Unknown filter.");
        }
        try {
            s = Sort.valueOf(sort.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SORT", "Unknown sort order.");
        }
        return ApiResponse.ok(customers.list(q, f, s, page, size));
    }

    // No "produces" restriction: a browser asking for JSON still gets the file (and never falls through to /{id}).
    @GetMapping("/export.csv")
    @PreAuthorize("hasAuthority('customers.export')")
    @Operation(summary = "Customer directory as CSV (Owner). Cells are protected against spreadsheet formulas; the export is audited.")
    public ResponseEntity<byte[]> export() {
        String csv = customers.exportCsv(CurrentUser.requireStaff());
        String name = "caffino-grand-customers-" + LocalDate.now(clock) + ".csv";
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + "\"")
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('customers.view')")
    @Operation(summary = "One customer's profile, saved addresses and totals")
    public ApiResponse<CustomerDetail> detail(@PathVariable UUID id) {
        return ApiResponse.ok(customers.detail(id));
    }

    @GetMapping("/{id}/orders")
    @PreAuthorize("hasAuthority('customers.view')")
    @Operation(summary = "The customer's orders, newest first (10 per page)")
    public ApiResponse<HistoryPage<OrderRow>> orders(@PathVariable UUID id, @RequestParam(defaultValue = "0") int page) {
        return ApiResponse.ok(customers.orders(id, page));
    }

    @GetMapping("/{id}/table-bookings")
    @PreAuthorize("hasAuthority('customers.view')")
    @Operation(summary = "The customer's table bookings, newest first (10 per page)")
    public ApiResponse<HistoryPage<TableBookingRow>> tableBookings(@PathVariable UUID id, @RequestParam(defaultValue = "0") int page) {
        return ApiResponse.ok(customers.tableBookings(id, page));
    }

    @GetMapping("/{id}/hall-enquiries")
    @PreAuthorize("hasAuthority('customers.view')")
    @Operation(summary = "Party hall enquiries the customer made, newest first (10 per page)")
    public ApiResponse<HistoryPage<HallEnquiryRow>> hallEnquiries(@PathVariable UUID id, @RequestParam(defaultValue = "0") int page) {
        return ApiResponse.ok(customers.hallEnquiries(id, page));
    }

    @GetMapping("/{id}/payments")
    @PreAuthorize("hasAuthority('customers.view') and hasAuthority('payments.view')")
    @Operation(summary = "Payments on the customer's orders and enquiries (needs payments.view too). No provider data.")
    public ApiResponse<HistoryPage<PaymentRow>> payments(@PathVariable UUID id, @RequestParam(defaultValue = "0") int page) {
        return ApiResponse.ok(customers.payments(id, page));
    }
}
