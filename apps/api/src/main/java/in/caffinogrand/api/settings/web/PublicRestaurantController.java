package in.caffinogrand.api.settings.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.settings.domain.BusinessHours;
import in.caffinogrand.api.settings.domain.BusinessService;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import in.caffinogrand.api.settings.repository.BusinessHoursRepository;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Public restaurant information for the website (contact details, hours, service toggles, policy
 * texts). Values the owner has not supplied are null, and the website hides them; nothing is
 * filled in here.
 */
@RestController
@RequestMapping("/api/v1/public/restaurant")
@Tag(name = "Public – Restaurant")
public class PublicRestaurantController {

    private final RestaurantSettingsRepository settings;
    private final BusinessHoursRepository hours;

    public PublicRestaurantController(RestaurantSettingsRepository settings, BusinessHoursRepository hours) {
        this.settings = settings;
        this.hours = hours;
    }

    public record Address(String line1, String line2, String city, String state, String postalCode, String country) {
    }

    public record OpeningWindow(@Schema(description = "ISO day: 1 = Monday … 7 = Sunday") int dayOfWeek,
                                String opensAt, String closesAt, boolean closesNextDay) {
    }

    public record Ordering(boolean acceptingOrders, boolean selfPickup, boolean driveIn, boolean delivery,
                           boolean onlinePayment, boolean payAtPickup) {
    }

    public record Policies(String terms, String privacy, String refund, String tableCancellation, String hallCancellation) {
    }

    public record RestaurantInfo(String name, Address address, String phone, String whatsapp, String email,
                                 Double latitude, Double longitude, List<OpeningWindow> openingHours,
                                 Ordering ordering, boolean tableBookingEnabled, Policies policies) {
    }

    @GetMapping
    @Transactional(readOnly = true)
    @Operation(summary = "Restaurant details for the website (null = not supplied yet)")
    public ApiResponse<RestaurantInfo> restaurant() {
        RestaurantSettings s = settings.findSingleton().orElseThrow();
        List<OpeningWindow> windows = hours.findByServiceOrderByDayOfWeekAscOpensAtAsc(BusinessService.RESTAURANT).stream()
                .map(PublicRestaurantController::window)
                .toList();
        return ApiResponse.ok(new RestaurantInfo(
                s.getName(),
                new Address(s.getAddressLine1(), s.getAddressLine2(), s.getCity(), s.getState(), s.getPostalCode(), s.getCountryCode()),
                s.getPhoneE164(), s.getWhatsappE164(), s.getEmail(),
                s.getLatitude() == null ? null : s.getLatitude().doubleValue(),
                s.getLongitude() == null ? null : s.getLongitude().doubleValue(),
                windows,
                new Ordering(s.isAcceptingOrders(), s.isSelfPickupEnabled(), s.isDriveInEnabled(), s.isDeliveryEnabled(),
                        s.isOnlinePaymentEnabled(), s.isPayAtPickupEnabled()),
                s.isTableBookingEnabled(),
                new Policies(s.getTermsText(), s.getPrivacyPolicy(), s.getRefundPolicy(), s.getTableCancellationPolicy(),
                        s.getHallCancellationPolicy())));
    }

    private static OpeningWindow window(BusinessHours h) {
        return new OpeningWindow(h.getDayOfWeek(), h.getOpensAt().toString(), h.getClosesAt().toString(), h.isClosesNextDay());
    }
}
