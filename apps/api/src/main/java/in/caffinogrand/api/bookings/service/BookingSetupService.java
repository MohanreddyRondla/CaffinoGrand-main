package in.caffinogrand.api.bookings.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.bookings.domain.RestaurantTable;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.bookings.repository.RestaurantTableRepository;
import in.caffinogrand.api.bookings.repository.TableBookingTableRepository;
import in.caffinogrand.api.bookings.web.BookingDtos.BookingSettings;
import in.caffinogrand.api.bookings.web.BookingDtos.HoursWindow;
import in.caffinogrand.api.bookings.web.BookingDtos.Requirement;
import in.caffinogrand.api.bookings.web.BookingDtos.Setup;
import in.caffinogrand.api.bookings.web.BookingDtos.TableDto;
import in.caffinogrand.api.bookings.web.BookingDtos.TableRequest;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.settings.domain.BusinessHours;
import in.caffinogrand.api.settings.domain.BusinessService;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import in.caffinogrand.api.settings.repository.BusinessHoursRepository;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Configuration that online booking depends on: the booking rules (settings.manage, owner), the
 * TABLE_BOOKING hours (settings.manage) and the tables (tables.manage, owner and manager). Values are
 * stored exactly as entered; an empty field is stored as NULL ("not set"), never as a default.
 */
@Service
public class BookingSetupService {

    private final BookingRules rules;
    private final RestaurantSettingsRepository settings;
    private final BusinessHoursRepository hours;
    private final RestaurantTableRepository tables;
    private final TableBookingTableRepository allocations;
    private final AuditService audit;
    private final Clock clock;

    public BookingSetupService(BookingRules rules, RestaurantSettingsRepository settings, BusinessHoursRepository hours,
                               RestaurantTableRepository tables, TableBookingTableRepository allocations, AuditService audit,
                               Clock clock) {
        this.rules = rules;
        this.settings = settings;
        this.hours = hours;
        this.tables = tables;
        this.allocations = allocations;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Setup get(AuthPrincipal staff) {
        BookingRules.Context ctx = rules.load();
        RestaurantSettings s = ctx.settings();
        List<Requirement> missing = ctx.missing().stream().map(m -> new Requirement(m.name(), m.message)).toList();
        List<HoursWindow> windows = ctx.hours().stream()
                .map(h -> new HoursWindow(h.getDayOfWeek(), h.getOpensAt(), h.getClosesAt(), h.isClosesNextDay())).toList();
        List<TableDto> all = tables.findAllByOrderBySortOrderAscCodeAsc().stream().map(BookingSetupService::dto).toList();
        return new Setup(ctx.open(), missing, settingsDto(s), windows, all,
                staff.hasPermission("settings.manage"), staff.hasPermission("tables.manage"));
    }

    @Transactional
    public Setup updateSettings(AuthPrincipal staff, BookingSettings req) {
        RestaurantSettings s = settings.findSingleton().orElseThrow(() -> ApiException.notFound("Settings"));
        Map<String, Object> before = settingsMap(settingsDto(s));
        s.setTableBookingEnabled(req.enabled());
        s.setTableBookingDurationMinutes(req.durationMinutes());
        s.setTableTurnoverBufferMinutes(req.turnoverBufferMinutes());
        s.setBookingAdvanceDays(req.advanceDays());
        s.setMaxGuestsPerBooking(req.maxGuests());
        s.setApprovalRequiredAboveGuests(req.approvalAboveGuests());
        s.setBookingGracePeriodMinutes(req.gracePeriodMinutes());
        s.setTableCancellationCutoffMinutes(req.cancellationCutoffMinutes());
        s.setTableCancellationPolicy(req.cancellationPolicy() == null || req.cancellationPolicy().isBlank() ? null : req.cancellationPolicy().trim());
        settings.flush();
        record(staff, AuditActions.TABLE_BOOKING_SETTINGS_UPDATED, "restaurant_settings", s.getId(), before, settingsMap(settingsDto(s)));
        return get(staff);
    }

    /** Replaces every TABLE_BOOKING opening window. Windows on the same day must not overlap. */
    @Transactional
    public Setup replaceHours(AuthPrincipal staff, List<HoursWindow> windows) {
        List<HoursWindow> sorted = windows.stream()
                .sorted(Comparator.comparingInt(HoursWindow::dayOfWeek).thenComparing(HoursWindow::opensAt)).toList();
        for (int i = 0; i < sorted.size(); i++) {
            HoursWindow w = sorted.get(i);
            if (!w.closesNextDay() && !w.closesAt().isAfter(w.opensAt())) {
                throw new FieldValidationException("windows[" + i + "]", "Closing time must be after opening time (or mark it as closing after midnight).");
            }
            if (i > 0) {
                HoursWindow prev = sorted.get(i - 1);
                if (prev.dayOfWeek() == w.dayOfWeek() && (prev.closesNextDay() || prev.closesAt().isAfter(w.opensAt()))) {
                    throw new FieldValidationException("windows[" + i + "]", "Opening windows on the same day must not overlap.");
                }
            }
        }
        List<BusinessHours> existing = hours.findByServiceOrderByDayOfWeekAscOpensAtAsc(BusinessService.TABLE_BOOKING);
        List<String> before = existing.stream().map(BookingSetupService::label).toList();
        hours.deleteAll(existing);
        hours.flush();
        List<BusinessHours> created = new ArrayList<>();
        for (HoursWindow w : sorted) {
            BusinessHours h = new BusinessHours();
            h.setService(BusinessService.TABLE_BOOKING);
            h.setDayOfWeek(w.dayOfWeek());
            h.setOpensAt(w.opensAt());
            h.setClosesAt(w.closesAt());
            h.setClosesNextDay(w.closesNextDay());
            created.add(h);
        }
        hours.saveAllAndFlush(created);
        record(staff, AuditActions.TABLE_BOOKING_HOURS_UPDATED, "business_hours", null,
                Map.of("windows", before), Map.of("windows", created.stream().map(BookingSetupService::label).toList()));
        return get(staff);
    }

    @Transactional
    public Setup saveTable(AuthPrincipal staff, UUID id, TableRequest req) {
        if (req.maxCapacity() < req.minCapacity()) {
            throw new FieldValidationException("maxCapacity", "Maximum seats must be at least the minimum.");
        }
        String code = req.code().trim().toUpperCase();
        RestaurantTable t;
        Map<String, Object> before = null;
        if (id == null) {
            if (tables.existsByCodeIgnoreCase(code)) throw ApiException.conflict("TABLE_CODE_TAKEN", "A table with this code already exists.");
            t = new RestaurantTable();
        } else {
            t = tables.findById(id).orElseThrow(() -> ApiException.notFound("Table"));
            before = tableMap(dto(t));
            if (!t.getCode().equalsIgnoreCase(code) && tables.existsByCodeIgnoreCase(code)) {
                throw ApiException.conflict("TABLE_CODE_TAKEN", "A table with this code already exists.");
            }
            if (t.isActive() && !req.active() && hasUpcomingBookings(t.getId())) {
                throw ApiException.conflict("TABLE_HAS_BOOKINGS",
                        "This table has upcoming confirmed bookings. Move or cancel them before switching it off.");
            }
        }
        t.setCode(code);
        t.setSeatingArea(req.seatingArea() == null || req.seatingArea().isBlank() ? null : req.seatingArea().trim());
        t.setMinCapacity(req.minCapacity());
        t.setMaxCapacity(req.maxCapacity());
        t.setCombinable(req.combinable());
        t.setActive(req.active());
        t.setSortOrder(req.sortOrder());
        tables.saveAndFlush(t);
        record(staff, AuditActions.RESTAURANT_TABLE_SAVED, "restaurant_table", t.getId(), before, tableMap(dto(t)));
        return get(staff);
    }

    /**
     * Removes a table that was never used. A table that has been given to any booking, past or future, is part
     * of that booking's record and cannot be deleted: it can only be switched off, which keeps the history and
     * stops it being offered.
     */
    @Transactional
    public Setup deleteTable(AuthPrincipal staff, UUID id) {
        RestaurantTable t = tables.findById(id).orElseThrow(() -> ApiException.notFound("Table"));
        if (allocations.existsByTable_Id(id)) {
            throw ApiException.conflict("TABLE_HAS_HISTORY",
                    "This table has been used for bookings, so it is kept for their records. Switch it off instead; it will no longer be offered.");
        }
        Map<String, Object> before = tableMap(dto(t));
        tables.delete(t);
        tables.flush();
        record(staff, AuditActions.RESTAURANT_TABLE_DELETED, "restaurant_table", id, before, null);
        return get(staff);
    }

    private boolean hasUpcomingBookings(UUID tableId) {
        Instant now = clock.instant();
        Instant far = LocalDate.of(9999, 1, 1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant();
        return allocations.findBlocks(now, far, TableBookingStatus.BLOCKING).stream().anyMatch(b -> b.tableId().equals(tableId));
    }

    static BookingSettings settingsDto(RestaurantSettings s) {
        return new BookingSettings(s.isTableBookingEnabled(), s.getTableBookingDurationMinutes(), s.getTableTurnoverBufferMinutes(),
                s.getBookingAdvanceDays(), s.getMaxGuestsPerBooking(), s.getApprovalRequiredAboveGuests(),
                s.getBookingGracePeriodMinutes(), s.getTableCancellationCutoffMinutes(), s.getTableCancellationPolicy());
    }

    static TableDto dto(RestaurantTable t) {
        return new TableDto(t.getId(), t.getCode(), t.getSeatingArea(), t.getMinCapacity(), t.getMaxCapacity(),
                t.isCombinable(), t.isActive(), t.getSortOrder());
    }

    private static String label(BusinessHours h) {
        return h.getDayOfWeek() + " " + h.getOpensAt() + "-" + h.getClosesAt() + (h.isClosesNextDay() ? "+1" : "");
    }

    private static Map<String, Object> settingsMap(BookingSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("enabled", s.enabled());
        m.put("durationMinutes", s.durationMinutes());
        m.put("turnoverBufferMinutes", s.turnoverBufferMinutes());
        m.put("advanceDays", s.advanceDays());
        m.put("maxGuests", s.maxGuests());
        m.put("approvalAboveGuests", s.approvalAboveGuests());
        m.put("gracePeriodMinutes", s.gracePeriodMinutes());
        m.put("cancellationCutoffMinutes", s.cancellationCutoffMinutes());
        m.put("cancellationPolicySet", s.cancellationPolicy() != null);
        return m;
    }

    private static Map<String, Object> tableMap(TableDto t) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("table", t.code());
        m.put("seatingArea", t.seatingArea());
        m.put("minCapacity", t.minCapacity());
        m.put("maxCapacity", t.maxCapacity());
        m.put("combinable", t.combinable());
        m.put("active", t.active());
        return m;
    }

    private void record(AuthPrincipal staff, String action, String entityType, UUID entityId,
                        Map<String, ?> before, Map<String, ?> after) {
        AuditService.AuditEvent e = new AuditService.AuditEvent(action, ActorType.STAFF, staff.userId(), entityType, entityId, before, after);
        AfterCommit.run(() -> audit.record(e));
    }

}
