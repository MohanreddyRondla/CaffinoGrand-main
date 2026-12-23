package in.caffinogrand.api.partyhall.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.partyhall.service.HallSetupService;
import in.caffinogrand.api.partyhall.service.HallStaffService;
import in.caffinogrand.api.partyhall.web.HallDtos.EnquiryList;
import in.caffinogrand.api.partyhall.web.HallDtos.HallRulesDto;
import in.caffinogrand.api.partyhall.web.HallDtos.HallSettings;
import in.caffinogrand.api.partyhall.web.HallDtos.HallSetup;
import in.caffinogrand.api.partyhall.web.HallDtos.HoursRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.NoteRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.PackageRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.PaymentRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.QuoteRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.ReasonRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.StaffEnquiry;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/party-hall")
@Tag(name = "Admin – Party hall", description = "Enquiry pipeline New → Quotation sent (→ date held) → Confirmed / Lost. "
        + "party_hall.view reads, party_hall.manage runs the pipeline, party_hall.record_payment records manual payments; "
        + "hall setup changes need settings.manage (owner). Kitchen staff have none of these.")
public class AdminPartyHallController {

    private final HallStaffService service;
    private final HallSetupService setup;

    public AdminPartyHallController(HallStaffService service, HallSetupService setup) {
        this.service = service;
        this.setup = setup;
    }

    @GetMapping("/enquiries")
    @PreAuthorize("hasAuthority('party_hall.view')")
    @Operation(summary = "Enquiries by stage: all, new, quoted, confirmed or lost, with counts")
    public ApiResponse<EnquiryList> list(@RequestParam(defaultValue = "all") String status) {
        return ApiResponse.ok(service.list(status));
    }

    @GetMapping("/enquiries/{n}")
    @PreAuthorize("hasAuthority('party_hall.view')")
    @Operation(summary = "Enquiry detail: quotation, payments, conflicting enquiries, history and allowed actions")
    public ApiResponse<StaffEnquiry> detail(@PathVariable long n) {
        return ApiResponse.ok(service.detail(CurrentUser.requireStaff(), n));
    }

    @PutMapping("/enquiries/{n}/note")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Save the internal (staff-only) note")
    public ApiResponse<StaffEnquiry> note(@PathVariable long n, @Valid @RequestBody NoteRequest r) {
        return ApiResponse.ok(service.note(CurrentUser.requireStaff(), n, r.note()));
    }

    @PostMapping("/enquiries/{n}/quote")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Send or revise the quotation (total, advance required, optional note). Nothing is messaged automatically.")
    public ApiResponse<StaffEnquiry> quote(@PathVariable long n, @Valid @RequestBody QuoteRequest r) {
        return ApiResponse.ok(service.quote(CurrentUser.requireStaff(), n, r));
    }

    @PostMapping("/enquiries/{n}/hold")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Hold the date after the customer accepts the quotation; expires after the configured hours")
    public ApiResponse<StaffEnquiry> hold(@PathVariable long n) {
        return ApiResponse.ok(service.hold(CurrentUser.requireStaff(), n));
    }

    @PostMapping("/enquiries/{n}/release-hold")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Release a date hold")
    public ApiResponse<StaffEnquiry> releaseHold(@PathVariable long n) {
        return ApiResponse.ok(service.releaseHold(CurrentUser.requireStaff(), n));
    }

    @PostMapping("/enquiries/{n}/confirm")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Mark as confirmed – only when the full required advance has been received (no override)")
    public ApiResponse<StaffEnquiry> confirm(@PathVariable long n) {
        return ApiResponse.ok(service.confirm(CurrentUser.requireStaff(), n));
    }

    @PostMapping("/enquiries/{n}/lost")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Mark an open enquiry as lost (reason required)")
    public ApiResponse<StaffEnquiry> lost(@PathVariable long n, @Valid @RequestBody ReasonRequest r) {
        return ApiResponse.ok(service.lost(CurrentUser.requireStaff(), n, r.reason()));
    }

    @PostMapping("/enquiries/{n}/cancel")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Cancel a confirmed booking (reason required; any refund is handled manually)")
    public ApiResponse<StaffEnquiry> cancel(@PathVariable long n, @Valid @RequestBody ReasonRequest r) {
        return ApiResponse.ok(service.cancel(CurrentUser.requireStaff(), n, r.reason()));
    }

    @PostMapping("/enquiries/{n}/complete")
    @PreAuthorize("hasAuthority('party_hall.manage')")
    @Operation(summary = "Mark a confirmed event as completed (after it has ended)")
    public ApiResponse<StaffEnquiry> complete(@PathVariable long n) {
        return ApiResponse.ok(service.complete(CurrentUser.requireStaff(), n));
    }

    @PostMapping("/enquiries/{n}/payments")
    @PreAuthorize("hasAuthority('party_hall.record_payment')")
    @Operation(summary = "Record a manual payment (cash, UPI, bank transfer, card at counter) with its receipt reference")
    public ApiResponse<StaffEnquiry> recordPayment(@PathVariable long n, @Valid @RequestBody PaymentRequest r) {
        return ApiResponse.ok(service.recordPayment(CurrentUser.requireStaff(), n, r));
    }

    @PostMapping("/enquiries/{n}/payments/{paymentId}/void")
    @PreAuthorize("hasAuthority('party_hall.record_payment')")
    @Operation(summary = "Void a manual payment recorded in error (reason required)")
    public ApiResponse<StaffEnquiry> voidPayment(@PathVariable long n, @PathVariable UUID paymentId, @Valid @RequestBody ReasonRequest r) {
        return ApiResponse.ok(service.voidPayment(CurrentUser.requireStaff(), n, paymentId, r.reason()));
    }

    // ------------------------------------------------------------------ setup

    @GetMapping("/setup")
    @PreAuthorize("hasAuthority('party_hall.view')")
    @Operation(summary = "Hall details, rules, slots, packages and what is missing before enquiries open")
    public ApiResponse<HallSetup> getSetup() {
        return ApiResponse.ok(setup.get(CurrentUser.requireStaff()));
    }

    @PutMapping("/setup/hall")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Owner: hall description, capacity and pricing (empty = not set)")
    public ApiResponse<HallSetup> saveHall(@Valid @RequestBody HallSettings r) {
        return ApiResponse.ok(setup.saveHall(CurrentUser.requireStaff(), r));
    }

    @PutMapping("/setup/rules")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Owner: advance rule, minimum notice, hold length, cancellation policy")
    public ApiResponse<HallSetup> saveRules(@Valid @RequestBody HallRulesDto r) {
        return ApiResponse.ok(setup.saveRules(CurrentUser.requireStaff(), r));
    }

    @PutMapping("/setup/slots")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Owner: replace the hall slots (one per opening window)")
    public ApiResponse<HallSetup> saveSlots(@Valid @RequestBody HoursRequest r) {
        return ApiResponse.ok(setup.saveHours(CurrentUser.requireStaff(), r.windows()));
    }

    @PostMapping("/setup/packages")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Owner: add a package")
    public ApiResponse<HallSetup> addPackage(@Valid @RequestBody PackageRequest r) {
        return ApiResponse.ok(setup.savePackage(CurrentUser.requireStaff(), null, r));
    }

    @PutMapping("/setup/packages/{id}")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Owner: edit or switch off a package")
    public ApiResponse<HallSetup> updatePackage(@PathVariable UUID id, @Valid @RequestBody PackageRequest r) {
        return ApiResponse.ok(setup.savePackage(CurrentUser.requireStaff(), id, r));
    }
}
