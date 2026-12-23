package in.caffinogrand.api.notifications.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Customer notifications: a customer only ever receives, reads and manages their own. */
public final class CustomerNotificationDtos {

    private CustomerNotificationDtos() {
    }

    static final String KEYS = "ORDER_CONFIRMATION|ORDER_PREPARATION|ORDER_READY|ORDER_CANCELLATION_REFUND|BOOKING_CONFIRMATION|BOOKING_REMINDERS"
            + "|BOOKING_CHANGES|HALL_ENQUIRY|HALL_QUOTATION|HALL_CONFIRMATION|OFFERS|NEW_DISHES|SEASONAL|ANNOUNCEMENTS";

    public record CustomerNotificationDto(
            UUID id,
            @Schema(allowableValues = {"ORDERS", "TABLE_BOOKINGS", "PARTY_HALL", "OFFERS"}) String topic,
            @Schema(description = "Event name, e.g. order.accepted") String type,
            String title, String body,
            @Schema(description = "Customer page to open; null when there is nothing to open") String link,
            Instant createdAt, Instant readAt) {
    }

    public record CustomerNotificationPage(List<CustomerNotificationDto> notifications, long unread, int page, int size, int totalPages, long total) {
    }

    public record Unread(long unread) {
    }

    /**
     * @param sent     false for a kind the restaurant does not send yet
     * @param paused   true when the restaurant has switched this whole topic off
     */
    public record Preference(String key, String topic, boolean enabled, boolean promotional, boolean sent, boolean paused) {
    }

    @Schema(description = "Which channels can deliver to customers right now. A channel without a configured provider is false; "
            + "nothing is ever sent, or reported as sent, through it.")
    public record Channels(boolean inApp, boolean email, boolean sms, boolean push) {
    }

    public record Preferences(List<Preference> preferences, Channels channels) {
    }

    public record PreferenceChange(@NotNull @Pattern(regexp = KEYS, message = "Unknown preference") String key, @NotNull Boolean enabled) {
    }

    public record PreferencesRequest(@NotEmpty(message = "Send at least one preference") @Size(max = 20) List<@Valid PreferenceChange> preferences) {
    }

    // ------------------------------------------------------------------ admin

    public record TopicSetting(String topic, boolean enabled) {
    }

    public record TopicChange(@NotNull @Pattern(regexp = "ORDERS|TABLE_BOOKINGS|PARTY_HALL|OFFERS", message = "Unknown topic") String topic,
                              @NotNull Boolean enabled) {
    }

    public record TopicsRequest(@NotEmpty(message = "Send at least one topic") @Size(max = 4) List<@Valid TopicChange> topics) {
    }

    /** @param optedIn how many customers currently accept this kind of promotional message */
    public record Audience(String kind, long optedIn) {
    }

    public record Announcement(UUID id, String kind, String title, String body, String link, int recipients, Instant sentAt) {
    }

    public record AdminView(List<TopicSetting> topics, Channels channels, List<Audience> audiences, List<Announcement> announcements) {
    }

    public record AnnouncementRequest(
            @NotNull @Pattern(regexp = "OFFERS|NEW_DISHES|SEASONAL|ANNOUNCEMENTS", message = "Choose what kind of message this is") String kind,
            @NotBlank(message = "Enter a title") @Size(max = 120, message = "Keep the title to 120 characters") String title,
            @NotBlank(message = "Enter the message") @Size(max = 500, message = "Keep the message to 500 characters") String message,
            @Size(max = 200) @Pattern(regexp = "^$|^/[A-Za-z0-9/_\\-]*$", message = "Use a page on this website, starting with /, e.g. /menu") String link) {
    }
}
