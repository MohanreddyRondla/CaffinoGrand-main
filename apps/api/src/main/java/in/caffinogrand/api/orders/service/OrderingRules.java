package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.menu.domain.MenuItem;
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
import java.util.Collection;
import java.util.List;
import java.util.Objects;

/**
 * Ordering rules taken from the restaurant settings and ORDERING business hours. Nothing is assumed:
 * an unset value disables the feature that needs it (no prep estimate, no scheduled pickup) rather
 * than falling back to an invented default.
 */
@Component
public class OrderingRules {

    /** Upper bound on generated slots, so a misconfigured horizon cannot produce a huge list. */
    static final int MAX_SLOTS = 200;

    private final RestaurantSettingsRepository settingsRepository;
    private final BusinessHoursRepository hoursRepository;
    private final Clock clock;

    public OrderingRules(RestaurantSettingsRepository settingsRepository, BusinessHoursRepository hoursRepository, Clock clock) {
        this.settingsRepository = settingsRepository;
        this.hoursRepository = hoursRepository;
        this.clock = clock;
    }

    public record Window(Instant opens, Instant closes) {
        boolean contains(Instant t) {
            return !t.isBefore(opens) && t.isBefore(closes);
        }
    }

    public record Context(RestaurantSettings settings, List<BusinessHours> hours, ZoneId zone, Instant now) {

        public boolean hoursConfigured() {
            return !hours.isEmpty();
        }

        public boolean schedulingConfigured() {
            return settings.getPickupSlotIntervalMinutes() != null && hoursConfigured();
        }
    }

    public Context load() {
        RestaurantSettings s = settingsRepository.findSingleton()
                .orElseThrow(() -> new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "ORDERING_UNAVAILABLE",
                        "Online ordering is not available right now."));
        List<BusinessHours> hours = hoursRepository.findByServiceOrderByDayOfWeekAscOpensAtAsc(BusinessService.ORDERING);
        return new Context(s, hours, ZoneId.of(s.getTimezone()), clock.instant());
    }

    /** Ordering windows that overlap [from, to], including yesterday's windows that close after midnight. */
    public List<Window> windows(Context ctx, LocalDate fromDate, LocalDate toDate) {
        List<Window> out = new ArrayList<>();
        for (LocalDate d = fromDate.minusDays(1); !d.isAfter(toDate); d = d.plusDays(1)) {
            int dow = d.getDayOfWeek().getValue();
            for (BusinessHours h : ctx.hours()) {
                if (h.getDayOfWeek() != dow) continue;
                ZonedDateTime opens = d.atTime(h.getOpensAt()).atZone(ctx.zone());
                ZonedDateTime closes = (h.isClosesNextDay() ? d.plusDays(1) : d).atTime(h.getClosesAt()).atZone(ctx.zone());
                if (closes.isAfter(opens)) out.add(new Window(opens.toInstant(), closes.toInstant()));
            }
        }
        out.sort((a, b) -> a.opens().compareTo(b.opens()));
        return out;
    }

    /** True when no ordering hours are configured (the on/off switch alone decides) or now is inside a window. */
    public boolean openNow(Context ctx) {
        if (!ctx.hoursConfigured()) return true;
        LocalDate today = ctx.now().atZone(ctx.zone()).toLocalDate();
        return windows(ctx, today, today).stream().anyMatch(w -> w.contains(ctx.now()));
    }

    /**
     * Preparation estimate: the longer of the restaurant default and the slowest dish in the cart.
     * Null when neither is configured (the UI then shows no estimate).
     */
    public Integer prepMinutes(Context ctx, Collection<MenuItem> items) {
        Integer max = ctx.settings().getDefaultPrepTimeMinutes();
        for (MenuItem i : items) {
            if (i.getPrepTimeMinutes() != null && (max == null || i.getPrepTimeMinutes() > max)) max = i.getPrepTimeMinutes();
        }
        return max;
    }

    /**
     * Pickup slots: aligned to the configured interval from each window's opening time, starting at
     * least one preparation time from now, ending inside the window, up to the scheduling horizon
     * (same day when unset). Empty when scheduling is not configured.
     */
    public List<Slot> slots(Context ctx, Integer prepMinutes) {
        if (!ctx.schedulingConfigured()) return List.of();
        Duration interval = Duration.ofMinutes(ctx.settings().getPickupSlotIntervalMinutes());
        Instant earliest = ctx.now().plus(Duration.ofMinutes(prepMinutes == null ? 0 : prepMinutes));
        int daysAhead = Objects.requireNonNullElse(ctx.settings().getMaxScheduleDaysAhead(), 0);
        LocalDate today = ctx.now().atZone(ctx.zone()).toLocalDate();
        List<Slot> slots = new ArrayList<>();
        for (Window w : windows(ctx, today, today.plusDays(daysAhead))) {
            LocalDate windowDay = w.opens().atZone(ctx.zone()).toLocalDate();
            if (windowDay.isAfter(today.plusDays(daysAhead))) continue;
            for (Instant start = w.opens(); !start.plus(interval).isAfter(w.closes()); start = start.plus(interval)) {
                if (start.isBefore(earliest)) continue;
                slots.add(new Slot(start, start.plus(interval)));
                if (slots.size() >= MAX_SLOTS) return slots;
            }
        }
        return slots;
    }

    /** A pickup slot (service-level type; the web layer maps it to its DTO). */
    public record Slot(Instant start, Instant end) {
    }
}
