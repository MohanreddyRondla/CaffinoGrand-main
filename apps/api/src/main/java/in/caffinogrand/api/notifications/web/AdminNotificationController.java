package in.caffinogrand.api.notifications.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.notifications.staff.StaffNotificationService;
import in.caffinogrand.api.notifications.web.NotificationDtos.NotificationPage;
import in.caffinogrand.api.notifications.web.NotificationDtos.PreferenceDto;
import in.caffinogrand.api.notifications.web.NotificationDtos.PreferencesRequest;
import in.caffinogrand.api.notifications.web.NotificationDtos.UnreadCount;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * The signed-in staff member's own notifications. Any staff account may call these (the URL rule
 * requires a staff session); what a person receives is decided when the notification is created,
 * from their permissions. There is deliberately no endpoint that creates a notification.
 */
@RestController
@RequestMapping("/api/v1/admin/notifications")
@Tag(name = "Admin – Notifications", description = "The signed-in staff member's own in-app notifications, read state and preferences. "
        + "Notifications are created by the server from real events only.")
public class AdminNotificationController {

    private final StaffNotificationService notifications;

    public AdminNotificationController(StaffNotificationService notifications) {
        this.notifications = notifications;
    }

    @GetMapping
    @Operation(summary = "Own notifications, newest first, with the unread count")
    public ApiResponse<NotificationPage> list(@RequestParam(defaultValue = "false") boolean unreadOnly,
                                              @RequestParam(defaultValue = "0") int page,
                                              @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(notifications.list(CurrentUser.requireStaff(), unreadOnly, page, size));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "How many of the staff member's notifications are unread")
    public ApiResponse<UnreadCount> unreadCount() {
        return ApiResponse.ok(new UnreadCount(notifications.unreadCount(CurrentUser.requireStaff())));
    }

    @PostMapping("/{id}/read")
    @Operation(summary = "Mark one of your own notifications as read (404 for anyone else's)")
    public ApiResponse<UnreadCount> markRead(@PathVariable UUID id) {
        return ApiResponse.ok(new UnreadCount(notifications.markRead(CurrentUser.requireStaff(), id)));
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all of your notifications as read")
    public ApiResponse<UnreadCount> markAllRead() {
        return ApiResponse.ok(new UnreadCount(notifications.markAllRead(CurrentUser.requireStaff())));
    }

    @GetMapping("/preferences")
    @Operation(summary = "Your notification topics: which your role can receive and which you have switched on")
    public ApiResponse<List<PreferenceDto>> preferences() {
        return ApiResponse.ok(notifications.preferences(CurrentUser.requireStaff()));
    }

    @PutMapping("/preferences")
    @Operation(summary = "Switch your own topics on or off (only topics your role can receive)")
    public ApiResponse<List<PreferenceDto>> updatePreferences(@Valid @RequestBody PreferencesRequest request) {
        return ApiResponse.ok(notifications.updatePreferences(CurrentUser.requireStaff(), request.preferences()));
    }
}
