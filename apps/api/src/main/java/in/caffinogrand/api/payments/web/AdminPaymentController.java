package in.caffinogrand.api.payments.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.payments.domain.PaymentReconciliationReport;
import in.caffinogrand.api.payments.service.PaymentAdminService;
import in.caffinogrand.api.payments.service.PaymentReconciliationService;
import in.caffinogrand.api.payments.service.RefundService;
import in.caffinogrand.api.payments.web.PaymentDtos.Overview;
import in.caffinogrand.api.payments.web.PaymentDtos.PaymentDetail;
import in.caffinogrand.api.payments.web.PaymentDtos.PaymentPage;
import in.caffinogrand.api.payments.web.PaymentDtos.RefundRequest;
import in.caffinogrand.api.payments.web.PaymentDtos.ReportView;
import in.caffinogrand.api.payments.web.PaymentDtos.WebhookLine;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Owner / manager payments (payments.view; refunds need payments.refund). Kitchen staff have neither. */
@RestController
@RequestMapping("/api/v1/admin/payments")
@Tag(name = "Admin – Payments", description = "Payments, refunds and reconciliation for owners and managers.")
public class AdminPaymentController {

    private final PaymentAdminService admin;
    private final RefundService refunds;
    private final PaymentReconciliationService reconciliation;

    public AdminPaymentController(PaymentAdminService admin, RefundService refunds, PaymentReconciliationService reconciliation) {
        this.admin = admin;
        this.refunds = refunds;
        this.reconciliation = reconciliation;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('payments.view')")
    @Operation(summary = "List payments", description = "purpose: ORDER | PARTY_HALL; method: ONLINE | COUNTER; dates in India time.")
    public ApiResponse<PaymentPage> list(@RequestParam(required = false) String purpose, @RequestParam(required = false) String status,
                                         @RequestParam(required = false) String method,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                         @RequestParam(defaultValue = "0") int page) {
        return ApiResponse.ok(admin.list(purpose, status, method, from, to, page));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('payments.view')")
    @Operation(summary = "Payment detail with transactions, refunds and webhook events")
    public ApiResponse<PaymentDetail> detail(@PathVariable UUID id) {
        return ApiResponse.ok(admin.detail(CurrentUser.requireStaff(), id));
    }

    @PostMapping("/{id}/recheck")
    @PreAuthorize("hasAuthority('payments.view')")
    @Operation(summary = "Re-check this payment and its refunds with Razorpay now")
    public ApiResponse<PaymentDetail> recheck(@PathVariable UUID id) {
        AuthPrincipal staff = CurrentUser.requireStaff();
        reconciliation.recheck(staff, id);
        return ApiResponse.ok(admin.detail(staff, id));
    }

    @PostMapping("/{id}/refunds")
    @PreAuthorize("hasAuthority('payments.refund')")
    @Operation(summary = "Refund part or all of an online payment",
            description = "Requires an Idempotency-Key header; repeating the same request never refunds twice.")
    public ApiResponse<PaymentDetail> refund(@PathVariable UUID id, @RequestHeader(name = "Idempotency-Key", required = false) String key,
                                             @Valid @RequestBody RefundRequest request) {
        AuthPrincipal staff = CurrentUser.requireStaff();
        refunds.requestStaffRefund(staff, id, request.amount(), request.reason(), key);
        return ApiResponse.ok(admin.detail(staff, id));
    }

    @GetMapping("/reconciliation")
    @PreAuthorize("hasAuthority('payments.view')")
    @Operation(summary = "Latest reconciliation summaries")
    public ApiResponse<Overview> overview() {
        return ApiResponse.ok(admin.overview());
    }

    @PostMapping("/reconciliation/run")
    @PreAuthorize("hasAuthority('payments.view')")
    @Operation(summary = "Run reconciliation now (re-check with Razorpay and summarise the last 24 hours)")
    public ApiResponse<ReportView> run() {
        AuthPrincipal staff = CurrentUser.requireStaff();
        PaymentReconciliationReport r = reconciliation.runReport(PaymentReconciliationReport.Trigger.MANUAL, staff.userId());
        return ApiResponse.ok(admin.report(r.getId()));
    }

    @GetMapping("/webhooks")
    @PreAuthorize("hasAuthority('payments.view')")
    @Operation(summary = "Recent webhook deliveries (no payloads)")
    public ApiResponse<List<WebhookLine>> webhooks() {
        return ApiResponse.ok(admin.recentWebhooks());
    }
}
