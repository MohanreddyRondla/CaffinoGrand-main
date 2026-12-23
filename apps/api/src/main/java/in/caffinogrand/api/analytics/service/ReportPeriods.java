package in.caffinogrand.api.analytics.service;

import in.caffinogrand.api.analytics.web.ReportDtos.Period;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Locale;

/**
 * Turns "today", "last 7 days" or a custom range into exact instants, using the restaurant's own
 * time zone (restaurant_settings.timezone, Asia/Kolkata), never the server's. A business day runs
 * from midnight to midnight in that zone, so an order at 00:30 IST belongs to the new day even
 * though it is still "yesterday" in UTC.
 */
@Component
public class ReportPeriods {

    public enum Range { TODAY, YESTERDAY, LAST_7_DAYS, LAST_30_DAYS, CUSTOM }

    /** Longest custom range, so one request cannot aggregate years of rows. */
    public static final int MAX_DAYS = 366;

    /** A resolved period: the dates shown to staff and the half-open instant range [start, end) used in queries. */
    public record Resolved(Period period, Instant start, Instant end, ZoneId zone) {
    }

    private final RestaurantSettingsRepository settings;
    private final Clock clock;

    public ReportPeriods(RestaurantSettingsRepository settings, Clock clock) {
        this.settings = settings;
        this.clock = clock;
    }

    public ZoneId zone() {
        return ZoneId.of(settings.findSingleton().orElseThrow(() -> ApiException.notFound("Settings")).getTimezone());
    }

    /** The restaurant's current business date. */
    public LocalDate today() {
        return clock.instant().atZone(zone()).toLocalDate();
    }

    public Resolved today(ZoneId zone) {
        LocalDate day = clock.instant().atZone(zone).toLocalDate();
        return of(Range.TODAY, day, day, zone);
    }

    public Resolved resolve(String range, LocalDate from, LocalDate to) {
        Range r;
        try {
            r = Range.valueOf(range == null ? "TODAY" : range.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RANGE", "Unknown date range.");
        }
        ZoneId zone = zone();
        LocalDate today = clock.instant().atZone(zone).toLocalDate();
        return switch (r) {
            case TODAY -> of(r, today, today, zone);
            case YESTERDAY -> of(r, today.minusDays(1), today.minusDays(1), zone);
            case LAST_7_DAYS -> of(r, today.minusDays(6), today, zone);
            case LAST_30_DAYS -> of(r, today.minusDays(29), today, zone);
            case CUSTOM -> {
                if (from == null) throw new FieldValidationException("from", "Choose a start date.");
                if (to == null) throw new FieldValidationException("to", "Choose an end date.");
                if (to.isBefore(from)) throw new FieldValidationException("to", "The end date cannot be before the start date.");
                if (to.isAfter(today)) throw new FieldValidationException("to", "The end date cannot be in the future.");
                if (ChronoUnit.DAYS.between(from, to) + 1 > MAX_DAYS) {
                    throw new FieldValidationException("from", "Choose a range of " + MAX_DAYS + " days or less.");
                }
                yield of(r, from, to, zone);
            }
        };
    }

    private static Resolved of(Range range, LocalDate from, LocalDate to, ZoneId zone) {
        Period period = new Period(range.name(), from, to, (int) ChronoUnit.DAYS.between(from, to) + 1, zone.getId());
        return new Resolved(period, from.atStartOfDay(zone).toInstant(), to.plusDays(1).atStartOfDay(zone).toInstant(), zone);
    }
}
