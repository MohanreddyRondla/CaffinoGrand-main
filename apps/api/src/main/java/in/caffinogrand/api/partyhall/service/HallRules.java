package in.caffinogrand.api.partyhall.service;

import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.partyhall.domain.PartyHall;
import in.caffinogrand.api.partyhall.domain.PartyHallPackage;
import in.caffinogrand.api.partyhall.repository.PartyHallPackageRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallRepository;
import in.caffinogrand.api.settings.domain.AdvanceType;
import in.caffinogrand.api.settings.domain.BusinessHours;
import in.caffinogrand.api.settings.domain.BusinessService;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import in.caffinogrand.api.settings.repository.BusinessHoursRepository;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Party hall rules from the owner's configuration: the hall row (capacity, pricing), its packages,
 * PARTY_HALL business hours (one bookable slot per opening window) and the hall settings (notice,
 * advance, hold length, cancellation policy). Nothing is assumed: enquiries open only when the hall
 * capacity and at least one slot exist, and every optional value that is unset hides its feature.
 */
@Component
public class HallRules {

    public enum Requirement {
        HALL("The party hall is not active."),
        CAPACITY("Hall capacity (maximum guests) is not set."),
        SLOTS("No party hall time slots (opening windows) are set.");

        public final String message;

        Requirement(String message) {
            this.message = message;
        }
    }

    private final RestaurantSettingsRepository settingsRepository;
    private final PartyHallRepository halls;
    private final PartyHallPackageRepository packages;
    private final BusinessHoursRepository hoursRepository;
    private final Clock clock;

    public HallRules(RestaurantSettingsRepository settingsRepository, PartyHallRepository halls, PartyHallPackageRepository packages,
                     BusinessHoursRepository hoursRepository, Clock clock) {
        this.settingsRepository = settingsRepository;
        this.halls = halls;
        this.packages = packages;
        this.hoursRepository = hoursRepository;
        this.clock = clock;
    }

    public record Slot(Instant startsAt, Instant endsAt) {
    }

    public record Context(RestaurantSettings settings, PartyHall hall, List<PartyHallPackage> packages, List<BusinessHours> hours,
                          ZoneId zone, Instant now) {

        public List<Requirement> missing() {
            List<Requirement> out = new ArrayList<>();
            if (hall == null) {
                out.add(Requirement.HALL);
                return out;
            }
            if (hall.getMaxGuests() == null) out.add(Requirement.CAPACITY);
            if (hours.isEmpty()) out.add(Requirement.SLOTS);
            return out;
        }

        public boolean open() {
            return missing().isEmpty();
        }

        public LocalDate today() {
            return now.atZone(zone).toLocalDate();
        }

        /** First date an enquiry may be for: today plus the minimum notice, when one is set. */
        public LocalDate earliestDate() {
            return today().plusDays(Objects.requireNonNullElse(settings.getHallMinNoticeDays(), 0));
        }

        public Integer holdHours() {
            return settings.getHallHoldHours();
        }
    }

    public Context load() {
        RestaurantSettings s = settingsRepository.findSingleton()
                .orElseThrow(() -> new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PARTY_HALL_UNAVAILABLE", "Party hall enquiries are not available right now."));
        PartyHall hall = halls.findByActiveTrue().stream().findFirst().orElse(null);
        List<PartyHallPackage> pkgs = hall == null ? List.of() : packages.findByPartyHallIdAndActiveTrueOrderBySortOrder(hall.getId());
        List<BusinessHours> hours = hoursRepository.findByServiceOrderByDayOfWeekAscOpensAtAsc(BusinessService.PARTY_HALL);
        return new Context(s, hall, pkgs, hours, ZoneId.of(s.getTimezone()), clock.instant());
    }

    /** The slots on a date: one per PARTY_HALL opening window that opens on that date. */
    public List<Slot> slots(Context ctx, LocalDate date) {
        List<Slot> out = new ArrayList<>();
        int dow = date.getDayOfWeek().getValue();
        for (BusinessHours h : ctx.hours()) {
            if (h.getDayOfWeek() != dow) continue;
            ZonedDateTime opens = date.atTime(h.getOpensAt()).atZone(ctx.zone());
            ZonedDateTime closes = (h.isClosesNextDay() ? date.plusDays(1) : date).atTime(h.getClosesAt()).atZone(ctx.zone());
            if (closes.isAfter(opens)) out.add(new Slot(opens.toInstant(), closes.toInstant()));
        }
        out.sort((a, b) -> a.startsAt().compareTo(b.startsAt()));
        return out;
    }

    /**
     * The advance the configured rule asks for on a quoted total: PERCENT of the total (rounded to
     * paise, half-up) or a FIXED amount (never more than the total). Null when no rule is set.
     */
    public static BigDecimal suggestedAdvance(RestaurantSettings s, BigDecimal quoted) {
        if (quoted == null || s.getHallAdvanceType() == null || s.getHallAdvanceValue() == null) return null;
        BigDecimal v = s.getHallAdvanceType() == AdvanceType.PERCENT
                ? quoted.multiply(s.getHallAdvanceValue()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP)
                : s.getHallAdvanceValue().setScale(2, RoundingMode.HALF_UP);
        return v.min(quoted.setScale(2, RoundingMode.HALF_UP));
    }

    public static String money(BigDecimal v) {
        return v == null ? null : v.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }
}
