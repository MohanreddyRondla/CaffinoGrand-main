package in.caffinogrand.api.bookings.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.bookings.domain.TableBooking;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.bookings.domain.TableBookingTable;
import in.caffinogrand.api.bookings.repository.TableBookingRepository;
import in.caffinogrand.api.bookings.repository.TableBookingTableRepository;
import in.caffinogrand.api.bookings.web.BookingDtos.AdminBookingList;
import in.caffinogrand.api.bookings.web.BookingDtos.AdminBookingRow;
import in.caffinogrand.api.bookings.web.BookingDtos.Counts;
import in.caffinogrand.api.bookings.web.BookingDtos.Requirement;
import in.caffinogrand.api.bookings.web.BookingDtos.SlotCapacity;
import in.caffinogrand.api.bookings.web.BookingDtos.SlotLoad;
import in.caffinogrand.api.bookings.web.BookingDtos.StaffBookingRequest;
import in.caffinogrand.api.bookings.web.BookingDtos.StaffSlots;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.EntityManager;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Staff side of table bookings (Admin – Table bookings). Permissions: table_bookings.view to read,
 * table_bookings.manage for every change (checked on the controller and again for the actions
 * offered in each row). Allowed transitions:
 *
 * <pre>
 * PENDING_APPROVAL → CONFIRMED  approve (tables allocated now; refused when none are free)
 * PENDING_APPROVAL → DECLINED   decline (reason required)
 * CONFIRMED        → SEATED     seat (from the booking's day)
 * SEATED           → COMPLETED  complete (frees the tables)
 * CONFIRMED        → NO_SHOW    no-show (after the start time plus the grace period, if one is set)
 * PENDING_APPROVAL / CONFIRMED → CANCELLED  cancel (reason required)
 * </pre>
 */
@Service
public class StaffBookingService {

    private final BookingRules rules;
    private final TableAvailability availability;
    private final TableBookingService creator;
    private final TableBookingRepository bookings;
    private final TableBookingTableRepository allocations;
    private final EntityManager em;

    public StaffBookingService(BookingRules rules, TableAvailability availability, TableBookingService creator,
                               TableBookingRepository bookings, TableBookingTableRepository allocations, EntityManager em) {
        this.rules = rules;
        this.availability = availability;
        this.creator = creator;
        this.bookings = bookings;
        this.allocations = allocations;
        this.em = em;
    }

    // ------------------------------------------------------------------ reads

    @Transactional(readOnly = true)
    public AdminBookingList list(AuthPrincipal staff, String range) {
        BookingRules.Context ctx = rules.load();
        LocalDate today = ctx.today();
        String r = range == null ? "today" : range.toLowerCase();
        LocalDate from = today;
        LocalDate to = switch (r) {
            case "today" -> today;
            case "tomorrow" -> {
                from = today.plusDays(1);
                yield from;
            }
            case "week" -> today.plusDays(6);
            case "approval" -> null;
            default -> throw new FieldValidationException("range", "Use today, tomorrow, week or approval.");
        };
        List<TableBooking> rows = to == null
                ? bookings.findByStatusFrom(TableBookingStatus.PENDING_APPROVAL, startOf(ctx, today))
                : bookings.findStartingBetween(startOf(ctx, from), startOf(ctx, to.plusDays(1)));
        Map<UUID, List<String>> tableCodes = tableCodes(rows);
        List<AdminBookingRow> out = rows.stream().map(b -> row(staff, b, ctx, tableCodes.getOrDefault(b.getId(), List.of()))).toList();
        int pending = (int) rows.stream().filter(b -> b.getStatus() == TableBookingStatus.PENDING_APPROVAL).count();
        int guests = rows.stream().filter(b -> TableBookingStatus.ACTIVE.contains(b.getStatus()) || b.getStatus() == TableBookingStatus.COMPLETED)
                .mapToInt(TableBooking::getPartySize).sum();
        List<Requirement> missing = ctx.missing().stream().map(m -> new Requirement(m.name(), m.message)).toList();
        return new AdminBookingList(r, from, to, ctx.open(), missing, new Counts(rows.size(), pending, guests), out,
                capacity(ctx, r.equals("tomorrow") ? today.plusDays(1) : today),
                rules.bookableDates(ctx), List.copyOf(ctx.seatingAreas()));
    }

    /** Slots on a date for the phone-booking drawer (no approval rule: staff confirm directly). */
    @Transactional(readOnly = true)
    public StaffSlots slots(LocalDate date, int partySize, String area) {
        BookingRules.Context ctx = rules.load();
        if (!ctx.timingConfigured()) return new StaffSlots(date, partySize, List.of());
        String a = area == null || area.isBlank() ? null : area.trim();
        return new StaffSlots(date, partySize, availability.slots(ctx, date, Math.max(1, partySize), a, false));
    }

    @Transactional(readOnly = true)
    public AdminBookingRow detail(AuthPrincipal staff, long bookingNumber) {
        TableBooking b = find(bookingNumber, false);
        return row(staff, b, rules.load(), codes(b));
    }

    // ------------------------------------------------------------------ changes

    @Transactional
    public AdminBookingRow create(AuthPrincipal staff, StaffBookingRequest req) {
        TableBooking b = creator.createByStaff(staff, user(staff), req.source(), req.guestName(), req.phone(), req.startsAt(),
                req.partySize(), req.seatingArea(), req.occasion(), req.specialRequest());
        return row(staff, b, rules.load(), codes(b));
    }

    @Transactional
    public AdminBookingRow approve(AuthPrincipal staff, long bookingNumber) {
        TableBooking b = find(bookingNumber, true);
        require(b, TableBookingStatus.PENDING_APPROVAL, "approve");
        BookingRules.Context ctx = rules.load();
        if (!b.getEndsAt().isAfter(ctx.now())) {
            throw ApiException.conflict("BOOKING_PAST", "This booking time has already passed. Decline it instead.");
        }
        var option = availability.lockAndAllocate(b.getStartsAt(), b.getEndsAt(), b.getPartySize(), b.getSeatingPreference(), true)
                .orElseThrow(() -> ApiException.conflict("NO_TABLE_AVAILABLE",
                        "No free table (or joinable tables) fits this group at that time. Decline it or contact the guest."));
        b.setApprovedAt(ctx.now());
        b.setApprovedBy(user(staff));
        b.transitionTo(TableBookingStatus.CONFIRMED, ActorType.STAFF, user(staff), "Approved");
        // The booking row must be CONFIRMED before its allocations are inserted (composite FK), and
        // the EXCLUDE constraint then checks the new allocations.
        bookings.flush();
        option.tables().forEach(b::allocate);
        bookings.flush();
        return changed(staff, b, ctx, AuditActions.TABLE_BOOKING_APPROVED, Map.of("tables", option.tables().size()));
    }

    @Transactional
    public AdminBookingRow decline(AuthPrincipal staff, long bookingNumber, String reason) {
        TableBooking b = find(bookingNumber, true);
        require(b, TableBookingStatus.PENDING_APPROVAL, "decline");
        b.setDeclinedReason(reason.trim());
        b.transitionTo(TableBookingStatus.DECLINED, ActorType.STAFF, user(staff), reason.trim());
        return changed(staff, b, rules.load(), AuditActions.TABLE_BOOKING_DECLINED, Map.of());
    }

    @Transactional
    public AdminBookingRow seat(AuthPrincipal staff, long bookingNumber) {
        TableBooking b = find(bookingNumber, true);
        require(b, TableBookingStatus.CONFIRMED, "seat");
        BookingRules.Context ctx = rules.load();
        if (ctx.today().isBefore(b.getStartsAt().atZone(ctx.zone()).toLocalDate())) {
            throw ApiException.conflict("TOO_EARLY", "Guests can be seated on the day of the booking.");
        }
        b.setSeatedAt(ctx.now());
        b.transitionTo(TableBookingStatus.SEATED, ActorType.STAFF, user(staff), null);
        return changed(staff, b, ctx, AuditActions.TABLE_BOOKING_SEATED, Map.of());
    }

    @Transactional
    public AdminBookingRow complete(AuthPrincipal staff, long bookingNumber) {
        TableBooking b = find(bookingNumber, true);
        require(b, TableBookingStatus.SEATED, "complete");
        BookingRules.Context ctx = rules.load();
        b.setCompletedAt(ctx.now());
        b.transitionTo(TableBookingStatus.COMPLETED, ActorType.STAFF, user(staff), null);
        return changed(staff, b, ctx, AuditActions.TABLE_BOOKING_COMPLETED, Map.of());
    }

    @Transactional
    public AdminBookingRow noShow(AuthPrincipal staff, long bookingNumber) {
        TableBooking b = find(bookingNumber, true);
        require(b, TableBookingStatus.CONFIRMED, "mark as no-show");
        BookingRules.Context ctx = rules.load();
        if (ctx.now().isBefore(noShowFrom(b, ctx))) {
            throw ApiException.conflict("TOO_EARLY", "A booking can be marked as a no-show only after its start time"
                    + (ctx.settings().getBookingGracePeriodMinutes() == null ? "." : " plus the grace period."));
        }
        b.transitionTo(TableBookingStatus.NO_SHOW, ActorType.STAFF, user(staff), null);
        return changed(staff, b, ctx, AuditActions.TABLE_BOOKING_NO_SHOW, Map.of());
    }

    @Transactional
    public AdminBookingRow cancel(AuthPrincipal staff, long bookingNumber, String reason) {
        TableBooking b = find(bookingNumber, true);
        if (!BookingViews.CUSTOMER_CANCELLABLE.contains(b.getStatus())) {
            throw ApiException.conflict("INVALID_TRANSITION", "Only pending or confirmed bookings can be cancelled.");
        }
        BookingRules.Context ctx = rules.load();
        b.setCancelledAt(ctx.now());
        b.setCancellationReason(reason.trim());
        b.transitionTo(TableBookingStatus.CANCELLED, ActorType.STAFF, user(staff), reason.trim());
        return changed(staff, b, ctx, AuditActions.TABLE_BOOKING_CANCELLED, Map.of());
    }

    // ------------------------------------------------------------------ helpers

    static Instant noShowFrom(TableBooking b, BookingRules.Context ctx) {
        return b.getStartsAt().plus(Duration.ofMinutes(Objects.requireNonNullElse(ctx.settings().getBookingGracePeriodMinutes(), 0)));
    }

    /** Actions this staff member may take on the booking now (the API enforces the same rules). */
    static List<String> allowedActions(AuthPrincipal staff, TableBooking b, BookingRules.Context ctx) {
        List<String> out = new ArrayList<>();
        if (!staff.hasPermission("table_bookings.manage")) return out;
        switch (b.getStatus()) {
            case PENDING_APPROVAL -> {
                if (b.getEndsAt().isAfter(ctx.now())) out.add("APPROVE");
                out.add("DECLINE");
                out.add("CANCEL");
            }
            case CONFIRMED -> {
                if (!ctx.today().isBefore(b.getStartsAt().atZone(ctx.zone()).toLocalDate())) out.add("SEAT");
                if (!ctx.now().isBefore(noShowFrom(b, ctx))) out.add("NO_SHOW");
                out.add("CANCEL");
            }
            case SEATED -> out.add("COMPLETE");
            default -> {
            }
        }
        return out;
    }

    private SlotCapacity capacity(BookingRules.Context ctx, LocalDate date) {
        if (!ctx.timingConfigured()) return new SlotCapacity(date, ctx.tables().size(), List.of());
        BookingRules.Context allDay = new BookingRules.Context(ctx.settings(), ctx.hours(), ctx.tables(), ctx.zone(),
                startOf(ctx, date).minusSeconds(1));
        List<Instant> starts = rules.slotStarts(allDay, date);
        if (starts.isEmpty()) return new SlotCapacity(date, ctx.tables().size(), List.of());
        var blocks = availability.blocks(starts.getFirst(), starts.getLast().plus(ctx.slotLength()));
        List<SlotLoad> loads = starts.stream()
                .map(s -> new SlotLoad(s, availability.tablesInUse(blocks, s, s.plus(ctx.slotLength())))).toList();
        return new SlotCapacity(date, ctx.tables().size(), loads);
    }

    private AdminBookingRow changed(AuthPrincipal staff, TableBooking b, BookingRules.Context ctx, String action, Map<String, ?> extra) {
        bookings.flush();
        creator.audited(action, ActorType.STAFF, staff.userId(), b, extra);
        return row(staff, b, ctx, codes(b));
    }

    private AdminBookingRow row(AuthPrincipal staff, TableBooking b, BookingRules.Context ctx, List<String> tables) {
        return new AdminBookingRow(b.getBookingNumber(), b.getStatus().name(), b.getSource().name(), b.getStartsAt(), b.getEndsAt(),
                b.getGuestName(), b.getGuestPhoneE164(), b.getPartySize(), b.getSeatingPreference(), tables, b.getOccasion(),
                b.getSpecialRequest(), b.isRequiresApproval(), b.getDeclinedReason(), b.getCancellationReason(),
                BookingViews.timeline(b), allowedActions(staff, b, ctx));
    }

    private Map<UUID, List<String>> tableCodes(List<TableBooking> rows) {
        Map<UUID, List<String>> out = new HashMap<>();
        if (rows.isEmpty()) return out;
        for (TableBookingTable a : allocations.findWithTables(rows.stream().map(TableBooking::getId).toList())) {
            out.computeIfAbsent(a.getBooking().getId(), k -> new ArrayList<>()).add(a.getTable().getCode());
        }
        out.values().forEach(l -> l.sort(Comparator.naturalOrder()));
        return out;
    }

    private List<String> codes(TableBooking b) {
        return tableCodes(List.of(b)).getOrDefault(b.getId(), List.of());
    }

    private static Instant startOf(BookingRules.Context ctx, LocalDate d) {
        return d.atStartOfDay(ctx.zone()).toInstant();
    }

    private TableBooking find(long bookingNumber, boolean lock) {
        return (lock ? bookings.findByBookingNumberForUpdate(bookingNumber) : bookings.findByBookingNumber(bookingNumber))
                .orElseThrow(() -> ApiException.notFound("Booking"));
    }

    private static void require(TableBooking b, TableBookingStatus expected, String action) {
        if (b.getStatus() != expected) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_TRANSITION",
                    "Cannot " + action + " a booking that is " + b.getStatus().name().toLowerCase().replace('_', ' ') + ".");
        }
    }

    private User user(AuthPrincipal staff) {
        return em.getReference(User.class, staff.userId());
    }
}
