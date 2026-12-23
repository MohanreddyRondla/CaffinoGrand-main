package in.caffinogrand.api.staff.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.staff.service.StaffAdminService;
import in.caffinogrand.api.staff.web.StaffDtos.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/staff")
@Tag(name = "Admin – Staff", description = "Staff accounts and roles. Viewing: staff.view (Owner, Manager). Changes: staff.manage (Owner).")
public class StaffAdminController {

    private final StaffAdminService service;

    public StaffAdminController(StaffAdminService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('staff.view')")
    @Operation(summary = "List staff accounts")
    public ApiResponse<List<StaffResponse>> list() {
        return ApiResponse.ok(service.list());
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('staff.view')")
    @Operation(summary = "Get one staff account")
    public ApiResponse<StaffResponse> get(@PathVariable UUID id) {
        return ApiResponse.ok(service.get(id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('staff.manage')")
    @Operation(summary = "Create a staff account with an initial password and roles")
    public ApiResponse<StaffResponse> create(@Valid @RequestBody CreateStaffRequest request) {
        return ApiResponse.ok(service.create(CurrentUser.requireStaff(), request));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAuthority('staff.manage')")
    @Operation(summary = "Update details, activate/deactivate, or clear a lockout")
    public ApiResponse<StaffResponse> update(@PathVariable UUID id, @Valid @RequestBody UpdateStaffRequest request) {
        return ApiResponse.ok(service.update(CurrentUser.requireStaff(), id, request));
    }

    @PatchMapping("/{id}/roles")
    @PreAuthorize("hasAuthority('staff.manage')")
    @Operation(summary = "Replace the staff member's roles (their sessions are ended)")
    public ApiResponse<StaffResponse> replaceRoles(@PathVariable UUID id, @Valid @RequestBody UpdateRolesRequest request) {
        return ApiResponse.ok(service.replaceRoles(CurrentUser.requireStaff(), id, request));
    }

    @PutMapping("/{id}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('staff.manage')")
    @Operation(summary = "Set a new password for a staff member (their sessions are ended)")
    public void resetPassword(@PathVariable UUID id, @Valid @RequestBody ResetPasswordRequest request) {
        service.resetPassword(CurrentUser.requireStaff(), id, request);
    }
}
