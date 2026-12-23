package in.caffinogrand.api.bookings.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.bookings.domain.BookingSource;
import in.caffinogrand.api.bookings.domain.TableBooking;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.bookings.repository.TableBookingRepository;
import in.caffinogrand.api.bookings.web.BookingDtos.Availability;
import in.caffinogrand.api.bookings.web.BookingDtos.BookingInfo;
import in.caffinogrand.api.bookings.web.BookingDtos.CreateBookingRequest;
import in.caffinogrand.api.bookings.web.BookingDtos.CustomerBooking;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.PhoneNumbers;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.common.security.RequestContext;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.customers.repository.CustomerRepository;
import in.caffinogrand.api.users.domain.User;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Creating table bookings (online by customers; by phone or walk-in by staff) and the customer's
 * own booking views. Every write locks the active tables first (see {@link TableAvailability}), so
 * two people cannot be given the same table for overlapping times.
 */
@Service
public class TableBookingService {

    static final Pattern NAME = Pattern.compile("^[\\p{L}][\\p{L} .'-]{0,118}[\\p{L}.]$|^[\\p{L}]$");
    static final List<String> OCCASIONS = List.of("Birthday", "Anniversary", "Business", "Family", "Date", "Other");

    private final BookingRules rules;
    private final TableAvailability availability;
    private final TableBookingRepository bookings;
    private final CustomerRepository customers;
    private final BookingViews views;
    private final RateLimiter rateLimiter;
    private final AuditService audit;

    public TableBookingService(BookingRules rules, TableAvailability availability, TableBookingRepository bookings,
                               CustomerRepository customers, BookingViews views, RateLimiter rateLimiter,
                               AuditService audit) {
        this.rules = rules;
        this.availability = availability;
        this.bookings = bookings;
        this.customers = customers;
        this.views = views;
        this.rateLimiter = rateLimiter;
        this.audit = audit;
    }

    // ------------------------------------------------------------------ public

    /** Nothing but {@code open = false} is published until every required setting is configured. */
    @Transactional(readOnly = true)
    public BookingInfo info() {
        BookingRules.Context ctx = rules.load();
        if (!ctx.open()) return new BookingInfo(false, List.of(), null, null, List.of(), null, null, null, null);
        var s = ctx.settings();
        // What the tables the restaurant has set up (and switched on) can seat. Read on every request: a table
        // added, changed or switched off in the admin is reflected at once.
        int max = s.getMaxGuestsPerBooking();
        int largestTable = ctx.tables().stream().mapToInt(t -> t.getMaxCapacity()).max().orElse(0);
        int largestGroup = 0;
        for (int n = max; n >= 1 && largestGroup == 0; n--) {
            if (!TableAllocator.optionsPerArea(ctx.tables(), n).isEmpty()) largestGroup = n;
        }
        return new BookingInfo(true, rules.bookableDates(ctx), s.getMaxGuestsPerBooking(), s.getApprovalRequiredAboveGuests(),
                List.copyOf(ctx.seatingAreas()), s.getTableBookingDurationMinutes(), s.getTableCancellationPolicy(),
                s.getTableCancellationCutoffMinutes(), new in.caffinogrand.api.bookings.web.BookingDtos.Seating(ctx.tables().size(), largestTable, largestGroup));
    }

    @Transactional(readOnly = true)
    public Availability availability(LocalDate date, int partySize, String area) {
        rateLimiter.consume("booking-availability", RequestContext.clientIp(), 120, Duration.ofMinutes(1));
        BookingRules.Context ctx = rules.load();
        if (!ctx.open()) throw unavailable();
        if (partySize < 1) throw new FieldValidationException("guests", "At least 1 guest.");
        String seating = seating(ctx, area);
        if (!rules.bookableDates(ctx).contains(date)) {
            throw new FieldValidationException("date", "Bookings are open from today to " + ctx.lastBookableDate() + ".");
        }
        if (partySize > ctx.settings().getMaxGuestsPerBooking()) {
            return new Availability(date, partySize, seating, true, false, List.of());
        }
        // Could the active tables seat this group at all, bookings aside? When not, every time is "full" for a
        // reason another date cannot fix, and the page says so instead of suggesting another date.
        var scoped = seating == null ? ctx.tables() : ctx.tables().stream().filter(t -> seating.equals(t.getSeatingArea())).toList();
        boolean seatable = !TableAllocator.optionsPerArea(scoped, partySize).isEmpty();
        return new Availability(date, partySize, seating, false, seatable, availability.slots(ctx, date, partySize, seating, true));
    }

    // ------------------------------------------------------------------ customer

    public record Result(long bookingNumber, boolean created) {
    }

    @Transactional
    public Result createOnline(AuthPrincipal me, CreateBookingRequest req) {
        rateLimiter.consume("table-booking", me.profileId().toString(), 10, Duration.ofMinutes(10));
        BookingRules.Context ctx = rules.load();
        if (!ctx.open()) throw unavailable();
        Integer max = ctx.settings().getMaxGuestsPerBooking();
        if (req.partySize() > max) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PARTY_TOO_LARGE",
                    "Table bookings are for up to " + max + " guests. For a larger group, please send a Party Hall enquiry.");
        }
        Instant start = req.startsAt();
        requireSlot(ctx, start, true);
        String seating = seating(ctx, req.seatingArea());
        String name = name(req.guestName(), "guestName");

        Customer customer = customers.findById(me.profileId())
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "This area is for customers."));
        String phone = customer.getUser().getPhoneE164();
        var existing = bookings.findFirstByGuestPhoneE164AndStartsAtAndStatusIn(phone, start, TableBookingStatus.ACTIVE);
        if (existing.isPresent()) {
            TableBooking e = existing.get();
            if (e.getCustomer() != null && e.getCustomer().getId().equals(customer.getId()) && e.getPartySize() == req.partySize()) {
                return new Result(e.getBookingNumber(), false); // double submit: same booking
            }
            throw ApiException.conflict("DUPLICATE_BOOKING", "You already have a booking at this time (#" + e.getBookingNumber() + ").");
        }

        boolean approval = ctx.needsApproval(req.partySize());
        Instant end = start.plus(ctx.blockLength());
        var option = availability.lockAndAllocate(start, end, req.partySize(), seating, false);
        if (option.isEmpty()) throw slotTaken();

        TableBooking b = new TableBooking();
        b.setCustomer(customer);
        b.setGuestName(name);
        b.setGuestPhoneE164(phone);
        b.setPartySize(req.partySize());
        b.setStartsAt(start);
        b.setEndsAt(end);
        b.setSource(BookingSource.ONLINE);
        b.setRequiresApproval(approval);
        b.setSeatingPreference(seating);
        b.setOccasion(occasion(req.occasion()));
        b.setSpecialRequest(trimToNull(req.specialRequest()));
        b.transitionTo(approval ? TableBookingStatus.PENDING_APPROVAL : TableBookingStatus.CONFIRMED, ActorType.CUSTOMER, null,
                approval ? "Waiting for the restaurant to confirm" : null);
        // Approval requests hold no table; staff allocate when they approve.
        if (!approval) option.get().tables().forEach(b::allocate);
        save(b);
        if (customer.getFullName() == null || customer.getFullName().isBlank()) customer.setFullName(name);
        audited(AuditActions.TABLE_BOOKING_CREATED, ActorType.CUSTOMER, me.userId(), b, Map.of("tables", option.get().tables().size()));
        return new Result(b.getBookingNumber(), true);
    }

    @Transactional(readOnly = true)
    public CustomerBooking get(AuthPrincipal me, long bookingNumber) {
        return views.customer(own(me, bookingNumber, false), rules.load());
    }

    @Transactional
    public CustomerBooking cancel(AuthPrincipal me, long bookingNumber, String reason) {
        TableBooking b = own(me, bookingNumber, true);
        BookingRules.Context ctx = rules.load();
        var c = BookingViews.cancellation(b, ctx);
        if (!BookingViews.CUSTOMER_CANCELLABLE.contains(b.getStatus())) {
            throw ApiException.conflict("NOT_CANCELLABLE", "This booking can no longer be cancelled.");
        }
        if (ctx.settings().getTableCancellationCutoffMinutes() == null) {
            throw ApiException.conflict("CANCELLATION_UNAVAILABLE", "Please contact the restaurant to change or cancel this booking.");
        }
        if (!c.allowed()) {
            throw ApiException.conflict("CANCELLATION_CUTOFF_PASSED", "It's too late to cancel online. Please contact the restaurant.");
        }
        b.setCancelledAt(ctx.now());
        b.setCancellationReason(trimToNull(reason) == null ? "Cancelled by customer" : reason.trim());
        b.transitionTo(TableBookingStatus.CANCELLED, ActorType.CUSTOMER, null, b.getCancellationReason());
        bookings.flush();
        audited(AuditActions.TABLE_BOOKING_CANCELLED, ActorType.CUSTOMER, me.userId(), b, Map.of());
        return views.customer(b, ctx);
    }

    // ------------------------------------------------------------------ staff (phone / walk-in)

    /**
     * Staff booking: PHONE needs a valid slot; WALK_IN seats the group now. Staff bookings are
     * confirmed straight away (no approval step) and are not limited by the online maximum group size,
     * only by the tables that are actually free.
     */
    @Transactional
    public TableBooking createByStaff(AuthPrincipal staff, User staffUser, String source, String guestName, String phoneInput,
                                      Instant startsAt, int partySize, String area, String occasion, String specialRequest) {
        BookingRules.Context ctx = rules.load();
        if (!ctx.timingConfigured() || ctx.tables().isEmpty()) {
            throw ApiException.conflict("BOOKING_SETUP_INCOMPLETE",
                    "Set the slot length, turnover time and at least one table before recording bookings.");
        }
        BookingSource src = BookingSource.valueOf(source);
        String name = name(guestName, "guestName");
        String phone;
        try {
            phone = PhoneNumbers.normalizeIndianMobile(phoneInput);
        } catch (ApiException e) {
            throw new FieldValidationException("phone", e.getMessage());
        }
        String seating = seating(ctx, area);
        Instant start;
        TableBookingStatus status;
        if (src == BookingSource.WALK_IN) {
            start = ctx.now().truncatedTo(java.time.temporal.ChronoUnit.MINUTES);
            status = TableBookingStatus.SEATED;
        } else {
            if (startsAt == null) throw new FieldValidationException("startsAt", "Choose a time slot.");
            start = startsAt;
            requireSlot(ctx, start, false);
            status = TableBookingStatus.CONFIRMED;
        }
        if (bookings.findFirstByGuestPhoneE164AndStartsAtAndStatusIn(phone, start, TableBookingStatus.ACTIVE).isPresent()) {
            throw ApiException.conflict("DUPLICATE_BOOKING", "This guest already has a booking at that time.");
        }
        Instant end = start.plus(ctx.blockLength());
        var option = availability.lockAndAllocate(start, end, partySize, seating, false);
        if (option.isEmpty()) throw slotTaken();

        TableBooking b = new TableBooking();
        b.setGuestName(name);
        b.setGuestPhoneE164(phone);
        b.setPartySize(partySize);
        b.setStartsAt(start);
        b.setEndsAt(end);
        b.setSource(src);
        b.setSeatingPreference(seating);
        b.setOccasion(occasion(occasion));
        b.setSpecialRequest(trimToNull(specialRequest));
        b.setCreatedBy(staffUser);
        if (status == TableBookingStatus.SEATED) b.setSeatedAt(ctx.now());
        b.transitionTo(status, ActorType.STAFF, staffUser, src == BookingSource.WALK_IN ? "Walk-in" : "Phone booking");
        option.get().tables().forEach(b::allocate);
        save(b);
        audited(AuditActions.TABLE_BOOKING_CREATED, ActorType.STAFF, staff.userId(), b, Map.of("tables", option.get().tables().size()));
        return b;
    }

    // ------------------------------------------------------------------ helpers

    /** The start must be one of the published slots on a bookable date (and in the future). */
    void requireSlot(BookingRules.Context ctx, Instant start, boolean online) {
        LocalDate date = start.atZone(ctx.zone()).toLocalDate();
        boolean dateOk = ctx.settings().getBookingAdvanceDays() == null ? !online && !date.isBefore(ctx.today())
                : !date.isBefore(ctx.today()) && !date.isAfter(ctx.lastBookableDate());
        // A slot that opened the previous evening (window past midnight) belongs to that day.
        boolean slotOk = rules.slotStarts(ctx, date).contains(start) || rules.slotStarts(ctx, date.minusDays(1)).contains(start);
        if (!dateOk || !slotOk) {
            throw new FieldValidationException("startsAt", "That time is not available for booking. Please choose a listed slot.");
        }
    }

    private void save(TableBooking b) {
        try {
            bookings.saveAndFlush(b);
        } catch (DataIntegrityViolationException e) {
            String constraint = e.getCause() instanceof ConstraintViolationException c ? c.getConstraintName() : null;
            if (constraint != null && constraint.contains("ux_tb_no_duplicate_active")) {
                throw ApiException.conflict("DUPLICATE_BOOKING", "There is already a booking for this number at that time.");
            }
            if (constraint != null && constraint.contains("ex_tbt_no_overlap")) throw slotTaken();
            throw e;
        }
    }

    private String seating(BookingRules.Context ctx, String area) {
        String a = trimToNull(area);
        if (a == null) return null;
        if (!ctx.seatingAreas().contains(a)) throw new FieldValidationException("seatingArea", "Choose one of the listed seating areas.");
        return a;
    }

    static String name(String input, String field) {
        String n = input == null ? "" : input.trim().replaceAll("\\s+", " ");
        if (!NAME.matcher(n).matches()) throw new FieldValidationException(field, "Please enter a name using letters only.");
        return n;
    }

    static String occasion(String input) {
        String o = trimToNull(input);
        if (o == null) return null;
        if (!OCCASIONS.contains(o)) throw new FieldValidationException("occasion", "Choose an occasion from the list.");
        return o;
    }

    static String trimToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private TableBooking own(AuthPrincipal me, long bookingNumber, boolean lock) {
        var found = lock ? bookings.findByBookingNumberForUpdate(bookingNumber) : bookings.findByBookingNumber(bookingNumber);
        return found.filter(b -> b.getCustomer() != null && b.getCustomer().getId().equals(me.profileId()))
                .orElseThrow(() -> ApiException.notFound("Booking"));
    }

    void audited(String action, ActorType actor, java.util.UUID userId, TableBooking b, Map<String, ?> extra) {
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("bookingNumber", b.getBookingNumber());
        details.put("status", b.getStatus().name());
        details.put("source", b.getSource().name());
        details.put("partySize", b.getPartySize());
        details.put("startsAt", b.getStartsAt().toString());
        details.putAll(extra);
        AuditService.AuditEvent e = AuditService.AuditEvent.of(action, actor, userId, "table_booking", b.getId(), details);
        AfterCommit.run(() -> audit.record(e));
    }

    static ApiException unavailable() {
        return new ApiException(HttpStatus.CONFLICT, "BOOKING_UNAVAILABLE", "Online table booking is not open yet. Please contact the restaurant.");
    }

    static ApiException slotTaken() {
        return ApiException.conflict("SLOT_FULL", "Sorry, that time was just taken. Please choose another time.");
    }
}
