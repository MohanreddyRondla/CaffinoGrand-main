package in.caffinogrand.api.auth.web;

import in.caffinogrand.api.auth.service.StaffAuthService;
import in.caffinogrand.api.auth.web.AuthDtos.*;
import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.common.security.SessionManager;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth/staff")
@Tag(name = "Auth – Staff", description = "Email and password login for Owner, Manager and Kitchen staff.")
public class StaffAuthController {

    private final StaffAuthService auth;
    private final SessionManager sessions;

    public StaffAuthController(StaffAuthService auth, SessionManager sessions) {
        this.auth = auth;
        this.sessions = sessions;
    }

    @PostMapping("/login")
    @Operation(summary = "Log in and start a staff session",
            description = "Errors: INVALID_CREDENTIALS (401; also returned while the account is locked), "
                    + "ACCOUNT_DISABLED (403), RATE_LIMITED (429).")
    public ApiResponse<StaffProfile> login(@Valid @RequestBody StaffLoginRequest request,
                                           HttpServletRequest http, HttpServletResponse response) {
        AuthPrincipal principal = auth.login(request.email().trim(), request.password());
        sessions.establish(principal, http, response);
        return ApiResponse.ok(toProfile(principal));
    }

    @PostMapping("/logout")
    @Operation(summary = "End the staff session")
    public ApiResponse<Void> logout(HttpServletRequest http, HttpServletResponse response) {
        auth.recordLogout(CurrentUser.requireStaff());
        sessions.terminate(http, response);
        return ApiResponse.ok(null);
    }

    @GetMapping("/me")
    @Operation(summary = "The logged-in staff member, with roles and permissions")
    public ApiResponse<StaffProfile> me() {
        return ApiResponse.ok(toProfile(CurrentUser.requireStaff()));
    }

    @PostMapping("/password")
    @Operation(summary = "Change your own password",
            description = "All your sessions end, including this one; log in again with the new password. "
                    + "Errors: CURRENT_PASSWORD_INCORRECT, PASSWORD_UNCHANGED, WEAK_PASSWORD (400).")
    public ApiResponse<Void> changePassword(@Valid @RequestBody ChangePasswordRequest request,
                                            HttpServletRequest http, HttpServletResponse response) {
        auth.changeOwnPassword(CurrentUser.requireStaff(), request.currentPassword(), request.newPassword());
        sessions.terminate(http, response);
        return ApiResponse.ok(null);
    }

    private static StaffProfile toProfile(AuthPrincipal p) {
        return new StaffProfile(p.profileId(), p.loginId(), p.displayName(), p.roles(), p.permissions());
    }
}
