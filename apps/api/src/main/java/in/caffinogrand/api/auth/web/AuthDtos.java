package in.caffinogrand.api.auth.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Request and response bodies for authentication. */
public final class AuthDtos {

    private AuthDtos() {
    }

    public record RequestOtpRequest(
            @NotBlank @Size(max = 20) @Schema(example = "9876543210", description = "Indian mobile number, with or without +91")
            String phone) {
    }

    @Schema(description = "Returned for every valid number, whether or not it has an account")
    public record OtpRequestedResponse(
            @Schema(example = "+91******3210") String maskedPhone,
            long expiresInSeconds,
            long resendAfterSeconds) {
    }

    public record VerifyOtpRequest(
            @NotBlank @Size(max = 20) String phone,
            @NotBlank @Pattern(regexp = "\\d{6,8}", message = "Enter the code from the SMS") String code) {
    }

    public record CustomerProfile(
            UUID id,
            String phone,
            String fullName,
            String email,
            String vehicleNumber,
            String vehicleDescription,
            Instant memberSince) {
    }

    public record CustomerLoginResponse(CustomerProfile customer, boolean newCustomer) {
    }

    public record StaffLoginRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(max = 128) String password) {
    }

    public record StaffProfile(
            @Schema(description = "Staff id") UUID id,
            String email,
            String displayName,
            List<String> roles,
            @Schema(description = "Permission codes, for showing or hiding admin features. The server checks them again on every request.")
            List<String> permissions) {
    }

    public record ChangePasswordRequest(@NotBlank @Size(max = 128) String currentPassword,
                                        @NotBlank @Size(max = 128) String newPassword) {
    }

    public record CsrfInfo(String cookieName, String headerName) {
    }
}
