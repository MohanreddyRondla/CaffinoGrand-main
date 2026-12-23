package in.caffinogrand.api.staff.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Request and response bodies for staff administration. */
public final class StaffDtos {

    private StaffDtos() {
    }

    public record StaffResponse(
            @Schema(description = "Staff id (used in /admin/staff/{id})") UUID id,
            String email,
            String displayName,
            String jobTitle,
            String employeeCode,
            boolean active,
            @Schema(description = "Temporarily locked after repeated failed logins") boolean locked,
            List<String> roles,
            Instant lastLoginAt,
            Instant createdAt) {
    }

    public record CreateStaffRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(max = 120) String displayName,
            @Size(max = 80) String jobTitle,
            @Size(max = 30) String employeeCode,
            @NotEmpty @Schema(example = "[\"KITCHEN_STAFF\"]") Set<String> roles,
            @NotBlank @Schema(description = "Initial password, given to the staff member in person. 12–64 characters, letters and numbers.")
            String temporaryPassword) {
    }

    /** Only the fields that are present are changed. */
    public record UpdateStaffRequest(
            @Size(min = 1, max = 120) String displayName,
            @Size(max = 80) String jobTitle,
            @Size(max = 30) String employeeCode,
            @Schema(description = "false deactivates the account and ends its sessions") Boolean active,
            @Schema(description = "true clears a temporary lockout") Boolean unlock) {
    }

    public record UpdateRolesRequest(@NotEmpty @Schema(example = "[\"MANAGER\"]") Set<String> roles) {
    }

    public record ResetPasswordRequest(@NotBlank String newPassword) {
    }
}
