package in.caffinogrand.api.notifications.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Staff notifications (Phase 10). A staff member only ever receives their own notifications. */
public final class NotificationDtos {

    private NotificationDtos() {
    }

    public record StaffNotificationDto(
            UUID id,
            @Schema(allowableValues = {"ORDERS", "PAYMENTS", "TABLE_BOOKINGS", "PARTY_HALL", "SYSTEM"}) String topic,
            @Schema(description = "Event name, e.g. order.placed") String type,
            String title, String body,
            @Schema(description = "Admin screen to open; null when there is nothing to open") String link,
            Instant createdAt, Instant readAt) {
    }

    public record NotificationPage(List<StaffNotificationDto> notifications, long unread, int page, int size, int totalPages, long total) {
    }

    public record UnreadCount(long unread) {
    }

    public record PreferenceDto(String topic, boolean enabled,
                                @Schema(description = "False when the staff member's role never receives this topic") boolean available) {
    }

    public record PreferenceChange(
            @NotNull @Pattern(regexp = "ORDERS|PAYMENTS|TABLE_BOOKINGS|PARTY_HALL|SYSTEM", message = "Unknown topic") String topic,
            @NotNull Boolean enabled) {
    }

    public record PreferencesRequest(@NotEmpty(message = "Send at least one preference") @Size(max = 10) List<@Valid PreferenceChange> preferences) {
    }
}
