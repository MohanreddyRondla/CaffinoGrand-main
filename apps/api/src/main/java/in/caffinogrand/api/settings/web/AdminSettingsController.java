package in.caffinogrand.api.settings.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.settings.domain.BusinessService;
import in.caffinogrand.api.settings.service.SettingsAdminService;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.ChargesRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.HoursRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.OrderingRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.PaymentsRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.PoliciesRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.ProfileRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.SettingsView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Locale;

@RestController
@RequestMapping("/api/v1/admin/settings")
@Tag(name = "Admin – Settings", description = "Restaurant profile, hours, ordering, tax, payment switches and policies. "
        + "Reading needs settings.view (Owner and Manager); every change needs settings.manage (Owner only). "
        + "No credential is ever returned or accepted here.")
public class AdminSettingsController {

    private final SettingsAdminService settings;

    public AdminSettingsController(SettingsAdminService settings) {
        this.settings = settings;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('settings.view')")
    @Operation(summary = "All settings, with the version to send back on a change (null = not set by the owner yet)")
    public ApiResponse<SettingsView> get() {
        return ApiResponse.ok(settings.get(CurrentUser.requireStaff()));
    }

    @PutMapping("/profile")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Save the business profile (empty = not set)")
    public ApiResponse<SettingsView> profile(@Valid @RequestBody ProfileRequest request) {
        return ApiResponse.ok(settings.updateProfile(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/hours/{service}")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Replace the opening windows of RESTAURANT or ORDERING (windows may close after midnight)")
    public ApiResponse<SettingsView> hours(@PathVariable String service, @Valid @RequestBody HoursRequest request) {
        BusinessService target;
        try {
            target = BusinessService.valueOf(service.trim().toUpperCase(Locale.ROOT).replace('-', '_'));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Unknown service.");
        }
        return ApiResponse.ok(settings.replaceHours(CurrentUser.requireStaff(), target, request.version(), request.windows()));
    }

    @PutMapping("/ordering")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Online ordering switch, pickup methods, preparation time, slots and minimum order. Delivery cannot be enabled.")
    public ApiResponse<SettingsView> ordering(@Valid @RequestBody OrderingRequest request) {
        return ApiResponse.ok(settings.updateOrdering(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/charges")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "GST rate, whether prices include it, and the packaging charge")
    public ApiResponse<SettingsView> charges(@Valid @RequestBody ChargesRequest request) {
        return ApiResponse.ok(settings.updateCharges(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/payments")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Online payment and pay-at-pickup switches. Provider keys and live mode are server configuration, not settings.")
    public ApiResponse<SettingsView> payments(@Valid @RequestBody PaymentsRequest request) {
        return ApiResponse.ok(settings.updatePayments(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/policies")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Refund, terms and privacy texts shown on the website")
    public ApiResponse<SettingsView> policies(@Valid @RequestBody PoliciesRequest request) {
        return ApiResponse.ok(settings.updatePolicies(CurrentUser.requireStaff(), request));
    }
}
