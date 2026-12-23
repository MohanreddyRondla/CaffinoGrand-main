package in.caffinogrand.api.customers.web;

import in.caffinogrand.api.auth.web.AuthDtos.CustomerProfile;
import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.customers.service.CustomerActivityService;
import in.caffinogrand.api.customers.service.CustomerProfileService;
import in.caffinogrand.api.customers.web.CustomerDtos.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/customers/me")
@Tag(name = "Customer – Own account", description = "The logged-in customer's own profile and saved information.")
public class CustomerProfileController {

    private final CustomerProfileService service;
    private final CustomerActivityService activity;

    public CustomerProfileController(CustomerProfileService service, CustomerActivityService activity) {
        this.service = service;
        this.activity = activity;
    }

    @GetMapping
    @Operation(summary = "My profile")
    public ApiResponse<CustomerProfile> profile() {
        return ApiResponse.ok(service.profile(CurrentUser.requireCustomer().profileId()));
    }

    @PatchMapping
    @Operation(summary = "Update my name, email or saved vehicle (for drive-in pickup)")
    public ApiResponse<CustomerProfile> update(@Valid @RequestBody UpdateProfileRequest request) {
        return ApiResponse.ok(service.update(CurrentUser.requireCustomer(), request));
    }

    @GetMapping("/addresses")
    @Operation(summary = "My saved addresses")
    public ApiResponse<List<AddressResponse>> addresses() {
        return ApiResponse.ok(service.addresses(CurrentUser.requireCustomer()));
    }

    @PostMapping("/addresses")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Save an address")
    public ApiResponse<AddressResponse> addAddress(@Valid @RequestBody AddressRequest request) {
        return ApiResponse.ok(service.addAddress(CurrentUser.requireCustomer(), request));
    }

    @GetMapping("/addresses/{id}")
    @Operation(summary = "One of my addresses (404 if it belongs to someone else)")
    public ApiResponse<AddressResponse> address(@PathVariable UUID id) {
        return ApiResponse.ok(service.address(CurrentUser.requireCustomer(), id));
    }

    @DeleteMapping("/addresses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete one of my addresses")
    public void deleteAddress(@PathVariable UUID id) {
        service.deleteAddress(CurrentUser.requireCustomer(), id);
    }

    @PutMapping("/addresses/{id}/default")
    @Operation(summary = "Make one of my addresses the default")
    public ApiResponse<AddressResponse> makeDefault(@PathVariable UUID id) {
        return ApiResponse.ok(activity.makeDefault(CurrentUser.requireCustomer(), id));
    }

    @GetMapping("/orders")
    @Operation(summary = "My order history, newest first")
    public ApiResponse<List<OrderSummary>> orders() {
        return ApiResponse.ok(activity.orders(CurrentUser.requireCustomer()));
    }

    @GetMapping("/bookings")
    @Operation(summary = "My table bookings and party hall enquiries")
    public ApiResponse<BookingHistory> bookings() {
        return ApiResponse.ok(activity.bookings(CurrentUser.requireCustomer()));
    }

    @GetMapping("/notification-preferences")
    @Operation(summary = "My notification preferences (order and booking updates, offers)")
    public ApiResponse<List<NotificationPreferenceDto>> preferences() {
        return ApiResponse.ok(activity.preferences(CurrentUser.requireCustomer()));
    }

    @PutMapping("/notification-preferences")
    @Operation(summary = "Update my notification preferences")
    public ApiResponse<List<NotificationPreferenceDto>> updatePreferences(@Valid @RequestBody List<@Valid NotificationPreferenceDto> changes) {
        return ApiResponse.ok(activity.updatePreferences(CurrentUser.requireCustomer(), changes));
    }
}
