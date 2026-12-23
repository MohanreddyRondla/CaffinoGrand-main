package in.caffinogrand.api.bookings.service;

import in.caffinogrand.api.bookings.domain.RestaurantTable;
import in.caffinogrand.api.bookings.repository.RestaurantTableRepository;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.settings.domain.BusinessHours;
import in.caffinogrand.api.settings.domain.BusinessService;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import in.caffinogrand.api.settings.repository.BusinessHoursRepository;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * Table booking rules, read from restaurant settings, TABLE_BOOKING business hours and the active
 * tables. Nothing is assumed: online booking stays closed until every required value is configured
 * (see {@link Context#missing()}), and an optional value that is unset only switches its feature off.
 *
 * <ul>
 *   <li>Slot length = {@code table_booking_duration_minutes}; slots start at each window's opening time
 *       and repeat every slot length while the whole slot fits inside the window.</li>
 *   <li>A booking blocks its tables for slot length + {@code table_turnover_buffer_minutes}.</li>
 *   <li>Dates: today up to {@code booking_advance_days} ahead.</li>
 *   <li>{@code max_guests_per_booking}: larger groups are pointed to the Party Hall (online only).</li>
 *   <li>{@code approval_required_above_guests} (optional): larger online bookings wait for staff approval.</li>
 * </ul>
 */
@Component
public class BookingRules {

    /** Safety cap so a misconfigured window cannot produce an enormous slot list. */
    static final int MAX_SLOTS_PER_DAY = 96;

    /** Settings that must be configured before online booking opens. */
    public enum Requirement {
        BOOKING_DISABLED("Online table booking is switched off."),
        DURATION("Booking duration (slot length) is not set."),
        TURNOVER_BUFFER("Turnover time between bookings is not set (it can be 0)."),
        ADVANCE_DAYS("How many days ahead bookings open is not set."),
        MAX_GUESTS("Maximum guests per booking is not set."),
        HOURS("Table booking hours are not set."),
        TABLES("No active tables are set up.");

        public final String message;

        Requirement(String message) {
            this.message = message;
        }
    }

    private final RestaurantSettingsRepository settingsRepository;
    private final BusinessHoursRepository hoursRepository;
    private final RestaurantTableRepository tableRepository;
    private final Clock clock;

    public BookingRules(RestaurantSettingsRepository settingsRepository, BusinessHoursRepository hoursRepository,
                        RestaurantTableRepository tableRepository, Clock clock) {
        this.settingsRepository = settingsRepository;
        this.hoursRepository = hoursRepository;
        this.tableRepository = tableRepository;
        this.clock = clock;
    }

    public record Window(Instant opens, Instant closes) {
    }

    public record Context(RestaurantSettings settings, List<BusinessHours> hours, List<RestaurantTable> tables,
                          ZoneId zone, Instant now) {

        public List<Requirement> missing() {
            List<Requirement> out = new ArrayList<>();
            if (!settings.isTableBookingEnabled()) out.add(Requirement.BOOKING_DISABLED);
            if (settings.getTableBookingDurationMinutes() == null) out.add(Requirement.DURATION);
            if (settings.getTableTurnoverBufferMinutes() == null) out.add(Requirement.TURNOVER_BUFFER);
            if (settings.getBookingAdvanceDays() == null) out.add(Requirement.ADVANCE_DAYS);
            if (settings.getMaxGuestsPerBooking() == null) out.add(Requirement.MAX_GUESTS);
            if (hours.isEmpty()) out.add(Requirement.HOURS);
            if (tables.isEmpty()) out.add(Requirement.TABLES);
            return out;
        }

        /** Online booking is open only when nothing required is missing. */
        public boolean open() {
            return missing().isEmpty();
        }

        /** Duration and buffer are enough for staff to record walk-ins and phone bookings. */
        public boolean timingConfigured() {
            return settings.getTableBookingDurationMinutes() != null && settings.getTableTurnoverBufferMinutes() != null;
        }

        public Duration slotLength() {
            return Duration.ofMinutes(settings.getTableBookingDurationMinutes());
        }

        /** How long a booking holds its tables: slot length plus turnover buffer. */
        public Duration blockLength() {
            return slotLength().plusMinutes(Objects.requireNonNullElse(settings.getTableTurnoverBufferMinutes(), 0));
        }

        public LocalDate today() {
            return now.atZone(zone).toLocalDate();
        }

        public LocalDate lastBookableDate() {
            return today().plusDays(Objects.requireNonNullElse(settings.getBookingAdvanceDays(), 0));
        }

        /** True when the group is above the optional approval threshold. */
        public boolean needsApproval(int partySize) {
            Integer above = settings.getApprovalRequiredAboveGuests();
            return above != null && partySize > above;
        }

        public Set<String> seatingAreas() {
            Set<String> areas = new LinkedHashSet<>();
            tables.stream().map(RestaurantTable::getSeatingArea).filter(a -> a != null && !a.isBlank()).forEach(areas::add);
            return areas;
        }
    }

    public Context load() {
        RestaurantSettings s = settingsRepository.findSingleton()
                .orElseThrow(() -> new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "BOOKING_UNAVAILABLE",
                        "Table booking is not available right now."));
        List<BusinessHours> hours = hoursRepository.findByServiceOrderByDayOfWeekAscOpensAtAsc(BusinessService.TABLE_BOOKING);
        List<RestaurantTable> tables = tableRepository.findByActiveTrueOrderBySortOrderAscCodeAsc();
        return new Context(s, hours, tables, ZoneId.of(s.getTimezone()), clock.instant());
    }

    /** Booking windows that open on the given date (windows past midnight belong to the day they open). */
    public List<Window> windows(Context ctx, LocalDate date) {
        List<Window> out = new ArrayList<>();
        int dow = date.getDayOfWeek().getValue();
        for (BusinessHours h : ctx.hours()) {
            if (h.getDayOfWeek() != dow) continue;
            ZonedDateTime opens = date.atTime(h.getOpensAt()).atZone(ctx.zone());
            ZonedDateTime closes = (h.isClosesNextDay() ? date.plusDays(1) : date).atTime(h.getClosesAt()).atZone(ctx.zone());
            if (closes.isAfter(opens)) out.add(new Window(opens.toInstant(), closes.toInstant()));
        }
        out.sort((a, b) -> a.opens().compareTo(b.opens()));
        return out;
    }

    /**
     * Slot start times on a date: every slot length from each window's opening while the slot ends
     * inside the window, excluding slots that have already started. Empty when timing is not configured.
     */
    public List<Instant> slotStarts(Context ctx, LocalDate date) {
        if (ctx.settings().getTableBookingDurationMinutes() == null) return List.of();
        Duration step = ctx.slotLength();
        Set<Instant> starts = new LinkedHashSet<>();
        for (Window w : windows(ctx, date)) {
            for (Instant s = w.opens(); !s.plus(step).isAfter(w.closes()); s = s.plus(step)) {
                if (s.isAfter(ctx.now())) starts.add(s);
                if (starts.size() >= MAX_SLOTS_PER_DAY) break;
            }
        }
        return starts.stream().sorted().toList();
    }

    /** Dates customers may choose: today through the advance-booking limit. */
    public List<LocalDate> bookableDates(Context ctx) {
        List<LocalDate> out = new ArrayList<>();
        if (ctx.settings().getBookingAdvanceDays() == null) return out;
        for (LocalDate d = ctx.today(); !d.isAfter(ctx.lastBookableDate()); d = d.plusDays(1)) out.add(d);
        return out;
    }
}
