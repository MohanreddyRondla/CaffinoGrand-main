package in.caffinogrand.api.bookings.service;

import in.caffinogrand.api.bookings.domain.TableBooking;
import in.caffinogrand.api.bookings.domain.TableBookingHistory;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.bookings.domain.TableBookingTable;
import in.caffinogrand.api.bookings.web.BookingDtos.Cancellation;
import in.caffinogrand.api.bookings.web.BookingDtos.CustomerBooking;
import in.caffinogrand.api.bookings.web.BookingDtos.TimelineEntry;
import in.caffinogrand.api.bookings.web.BookingDtos.Venue;
import in.caffinogrand.api.bookings.repository.TableBookingTableRepository;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** Maps bookings to API views. */
@Component
public class BookingViews {

    static final Set<TableBookingStatus> CUSTOMER_CANCELLABLE = EnumSet.of(TableBookingStatus.PENDING_APPROVAL, TableBookingStatus.CONFIRMED);

    private final TableBookingTableRepository allocations;

    public BookingViews(TableBookingTableRepository allocations) {
        this.allocations = allocations;
    }

    public CustomerBooking customer(TableBooking b, BookingRules.Context ctx) {
        List<TableBookingTable> tables = allocations.findByBookingId(b.getId());
        RestaurantSettings s = ctx.settings();
        Instant slotEnd = ctx.settings().getTableBookingDurationMinutes() == null ? b.getEndsAt()
                : b.getStartsAt().plus(ctx.slotLength());
        if (slotEnd.isAfter(b.getEndsAt())) slotEnd = b.getEndsAt();
        return new CustomerBooking(b.getBookingNumber(), b.getStatus().name(), b.getStartsAt(), slotEnd, b.getPartySize(),
                b.getSeatingPreference(), b.getOccasion(), b.getSpecialRequest(), b.getGuestName(), b.getGuestPhoneE164(),
                tables.size(), tables.size() > 1, b.getDeclinedReason(), b.getCancelledAt(), b.getCancellationReason(),
                cancellation(b, ctx), venue(s), timeline(b));
    }

    /**
     * Online cancellation is offered only when the owner has set a cutoff; without one the customer is
     * asked to contact the restaurant (no policy is assumed).
     */
    public static Cancellation cancellation(TableBooking b, BookingRules.Context ctx) {
        Integer cutoff = ctx.settings().getTableCancellationCutoffMinutes();
        String policy = ctx.settings().getTableCancellationPolicy();
        if (cutoff == null || !CUSTOMER_CANCELLABLE.contains(b.getStatus())) return new Cancellation(false, null, policy);
        Instant deadline = b.getStartsAt().minus(Duration.ofMinutes(cutoff));
        return new Cancellation(!ctx.now().isAfter(deadline), deadline, policy);
    }

    public static Venue venue(RestaurantSettings s) {
        String address = Stream.of(s.getAddressLine1(), s.getAddressLine2(), s.getCity(), s.getState(), s.getPostalCode())
                .filter(Objects::nonNull).map(String::trim).filter(x -> !x.isEmpty()).collect(Collectors.joining(", "));
        boolean hasStreet = s.getAddressLine1() != null && !s.getAddressLine1().isBlank();
        return new Venue(s.getName(), hasStreet ? address : null, s.getPhoneE164(),
                s.getLatitude() == null ? null : s.getLatitude().doubleValue(),
                s.getLongitude() == null ? null : s.getLongitude().doubleValue());
    }

    public static List<TimelineEntry> timeline(TableBooking b) {
        List<TimelineEntry> out = new ArrayList<>();
        for (TableBookingHistory h : b.getHistory()) {
            out.add(new TimelineEntry(h.getToStatus().name(), h.getCreatedAt(), h.getNote()));
        }
        return out;
    }
}
