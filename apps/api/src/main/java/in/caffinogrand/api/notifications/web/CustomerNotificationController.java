package in.caffinogrand.api.notifications.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.notifications.customer.CustomerNotificationService;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.CustomerNotificationPage;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.Preferences;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.PreferencesRequest;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.Unread;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/customers/me/notifications")
@Tag(name = "Customer - Notifications", description = "The signed-in customer's own in-app notifications, read state and preferences. "
        + "Notifications are created by the server from real events only; there is no endpoint that creates one.")
public class CustomerNotificationController {

    private final CustomerNotificationService notifications;

    public CustomerNotificationController(CustomerNotificationService notifications) {
        this.notifications = notifications;
    }

    @GetMapping
    @Operation(summary = "My notifications, newest first, with the unread count")
    public ApiResponse<CustomerNotificationPage> list(@RequestParam(defaultValue = "false") boolean unreadOnly,
                                                      @RequestParam(required = false) String filter,
                                                      @RequestParam(defaultValue = "0") int page,
                                                      @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(notifications.list(CurrentUser.requireCustomer(), unreadOnly, filter, page, size));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "How many of my notifications are unread")
    public ApiResponse<Unread> unreadCount() {
        return ApiResponse.ok(new Unread(notifications.unreadCount(CurrentUser.requireCustomer())));
    }

    @PostMapping("/{id}/read")
    @Operation(summary = "Mark one of my notifications as read (404 for anyone else's)")
    public ApiResponse<Unread> markRead(@PathVariable UUID id) {
        return ApiResponse.ok(new Unread(notifications.markRead(CurrentUser.requireCustomer(), id)));
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all of my notifications as read")
    public ApiResponse<Unread> markAllRead() {
        return ApiResponse.ok(new Unread(notifications.markAllRead(CurrentUser.requireCustomer())));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Remove one of my notifications from my list (404 for anyone else's)")
    public ApiResponse<Unread> delete(@PathVariable UUID id) {
        return ApiResponse.ok(new Unread(notifications.delete(CurrentUser.requireCustomer(), id)));
    }

    @GetMapping("/preferences")
    @Operation(summary = "Which updates I receive, and which channels the restaurant can deliver through")
    public ApiResponse<Preferences> preferences() {
        return ApiResponse.ok(notifications.preferences(CurrentUser.requireCustomer()));
    }

    @PutMapping("/preferences")
    @Operation(summary = "Switch my own updates on or off. Promotional kinds are off until switched on here.")
    public ApiResponse<Preferences> updatePreferences(@Valid @RequestBody PreferencesRequest request) {
        return ApiResponse.ok(notifications.updatePreferences(CurrentUser.requireCustomer(), request.preferences()));
    }
}