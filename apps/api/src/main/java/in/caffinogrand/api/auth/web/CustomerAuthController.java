package in.caffinogrand.api.auth.web;

import in.caffinogrand.api.auth.service.CustomerAuthService;
import in.caffinogrand.api.auth.web.AuthDtos.*;
import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.common.security.PhoneNumbers;
import in.caffinogrand.api.common.security.SessionManager;
import in.caffinogrand.api.customers.service.CustomerProfileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth/customer")
@Tag(name = "Auth – Customer", description = "Mobile OTP login. Registration happens automatically on the first successful verification.")
public class CustomerAuthController {

    private final CustomerAuthService auth;
    private final CustomerProfileService profiles;
    private final SessionManager sessions;

    public CustomerAuthController(CustomerAuthService auth, CustomerProfileService profiles, SessionManager sessions) {
        this.auth = auth;
        this.profiles = profiles;
        this.sessions = sessions;
    }

    @PostMapping("/request-otp")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(summary = "Send a login OTP by SMS",
            description = "Same response for registered and new numbers. Errors: INVALID_PHONE (400), OTP_RESEND_TOO_SOON / "
                    + "OTP_LIMIT_REACHED / RATE_LIMITED (429, with Retry-After), SMS_UNAVAILABLE (503).")
    public ApiResponse<OtpRequestedResponse> requestOtp(@Valid @RequestBody RequestOtpRequest request) {
        var issued = auth.requestOtp(request.phone());
        return ApiResponse.ok(new OtpRequestedResponse(PhoneNumbers.mask(issued.phoneE164()),
                issued.expiresInSeconds(), issued.resendAfterSeconds()));
    }

    @PostMapping("/verify-otp")
    @Operation(summary = "Verify the OTP and start a session",
            description = "Sets the HttpOnly session cookie. Errors: OTP_INVALID / OTP_EXPIRED / OTP_ATTEMPTS_EXCEEDED (400), "
                    + "ACCOUNT_DISABLED / ACCOUNT_NOT_ELIGIBLE (403), RATE_LIMITED (429).")
    public ApiResponse<CustomerLoginResponse> verifyOtp(@Valid @RequestBody VerifyOtpRequest request,
                                                        HttpServletRequest http, HttpServletResponse response) {
        var login = auth.verifyOtp(request.phone(), request.code());
        sessions.establish(login.principal(), http, response);
        return ApiResponse.ok(new CustomerLoginResponse(profiles.profile(login.customer().getId()), login.newCustomer()));
    }

    @PostMapping("/logout")
    @Operation(summary = "End the customer session")
    public ApiResponse<Void> logout(HttpServletRequest http, HttpServletResponse response) {
        auth.recordLogout(CurrentUser.requireCustomer());
        sessions.terminate(http, response);
        return ApiResponse.ok(null);
    }

    @GetMapping("/me")
    @Operation(summary = "The logged-in customer")
    public ApiResponse<CustomerProfile> me() {
        return ApiResponse.ok(profiles.profile(CurrentUser.requireCustomer().profileId()));
    }
}
