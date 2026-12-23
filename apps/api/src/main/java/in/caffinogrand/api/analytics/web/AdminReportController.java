package in.caffinogrand.api.analytics.web;

import in.caffinogrand.api.analytics.service.DashboardService;
import in.caffinogrand.api.analytics.service.ReportService;
import in.caffinogrand.api.analytics.service.ReportService.Export;
import in.caffinogrand.api.analytics.web.ReportDtos.Dashboard;
import in.caffinogrand.api.analytics.web.ReportDtos.Reports;
import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Locale;

@RestController
@RequestMapping("/api/v1/admin")
@Tag(name = "Admin – Reports and dashboard", description = "Aggregates from the real order, booking, enquiry and payment data. "
        + "Reports need reports.view (Owner and Manager); the payment report also needs payments.view. "
        + "The overview needs dashboard.view and returns only the sections the staff member may see. Kitchen staff have neither.")
public class AdminReportController {

    private final ReportService reports;
    private final DashboardService dashboard;

    public AdminReportController(ReportService reports, DashboardService dashboard) {
        this.reports = reports;
        this.dashboard = dashboard;
    }

    @GetMapping("/dashboard")
    @PreAuthorize("hasAuthority('dashboard.view')")
    @Operation(summary = "Today's figures and short lists for the overview (restaurant time zone). Sections without permission are null.")
    public ApiResponse<Dashboard> dashboard() {
        return ApiResponse.ok(dashboard.today(CurrentUser.requireStaff()));
    }

    @GetMapping("/reports")
    @PreAuthorize("hasAuthority('reports.view')")
    @Operation(summary = "Sales, orders, menu, table booking, party hall and payment reports for a period")
    public ApiResponse<Reports> reports(
            @RequestParam(defaultValue = "TODAY") @Parameter(description = "TODAY, YESTERDAY, LAST_7_DAYS, LAST_30_DAYS or CUSTOM") String range,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) @Parameter(description = "CUSTOM only: first day") LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) @Parameter(description = "CUSTOM only: last day") LocalDate to) {
        return ApiResponse.ok(reports.reports(CurrentUser.requireStaff(), range, from, to));
    }

    @GetMapping("/reports/export.csv")
    @PreAuthorize("hasAuthority('reports.view')")
    @Operation(summary = "One report as CSV for the same period (formula-safe, audited). The payments export also needs payments.view.")
    public ResponseEntity<byte[]> export(
            @RequestParam @Parameter(description = "SALES, ORDERS, MENU, TABLE_BOOKINGS, PARTY_HALL or PAYMENTS") String report,
            @RequestParam(defaultValue = "TODAY") String range,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        Export export;
        try {
            export = Export.valueOf(report.trim().toUpperCase(Locale.ROOT).replace('-', '_'));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REPORT", "Unknown report.");
        }
        String csv = reports.exportCsv(CurrentUser.requireStaff(), export, range, from, to);
        String name = "caffino-grand-" + export.name().toLowerCase(Locale.ROOT).replace('_', '-') + "-report.csv";
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + "\"")
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }
}
