package in.caffinogrand.api.notifications.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.notifications.customer.CustomerNotificationService;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.AdminView;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.AnnouncementRequest;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.TopicsRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/customer-notifications")
@Tag(name = "Admin - Customer notifications", description = "Which kinds of customer notification the restaurant sends, and offers or "
        + "announcements written by the Owner. Announcements reach only customers who have opted in.")
public class AdminCustomerNotificationController {

    private final CustomerNotificationService notifications;

    public AdminCustomerNotificationController(CustomerNotificationService notifications) {
        this.notifications = notifications;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('settings.view')")
    @Operation(summary = "Customer notification switches, channel availability, opted-in audience sizes and recent announcements")
    public ApiResponse<AdminView> view() {
        CurrentUser.requireStaff();
        return ApiResponse.ok(notifications.adminView());
    }

    @PutMapping("/topics")
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Switch a kind of customer notification on or off (Owner). A topic that is off creates no customer notifications.")
    public ApiResponse<AdminView> updateTopics(@Valid @RequestBody TopicsRequest request) {
        return ApiResponse.ok(notifications.updateTopics(CurrentUser.requireStaff(), request.topics()));
    }

    @PostMapping("/announcements")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('settings.manage')")
    @Operation(summary = "Send an offer or announcement to the customers who have opted in to that kind of message (Owner)")
    public ApiResponse<AdminView> announce(@Valid @RequestBody AnnouncementRequest request) {
        return ApiResponse.ok(notifications.sendAnnouncement(CurrentUser.requireStaff(), request));
    }
}