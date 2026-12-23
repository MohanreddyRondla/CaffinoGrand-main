package in.caffinogrand.api.partyhall.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.bookings.domain.BookingSource;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.common.security.RequestContext;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.customers.repository.CustomerRepository;
import in.caffinogrand.api.partyhall.domain.PartyEventType;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus;
import in.caffinogrand.api.partyhall.domain.PartyHallPackage;
import in.caffinogrand.api.partyhall.repository.BookingPaymentRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallRepository;
import in.caffinogrand.api.partyhall.web.HallDtos.CustomerEnquiry;
import in.caffinogrand.api.partyhall.web.HallDtos.DateSlots;
import in.caffinogrand.api.partyhall.web.HallDtos.EnquiryRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.HallInfo;
import in.caffinogrand.api.partyhall.web.HallDtos.HallSlot;
import in.caffinogrand.api.partyhall.web.HallDtos.WeeklySlot;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import static in.caffinogrand.api.partyhall.service.HallRules.money;

/**
 * Public party hall information and availability, and the customer's own enquiries. Submitting
 * requires an OTP-verified customer (the contact phone is the login number). Each submission locks
 * the hall row, so duplicate submissions and availability checks are serialised.
 */
@Service
public class HallEnquiryService {

    static final Pattern NAME = Pattern.compile("^[\\p{L}][\\p{L} .'-]{0,118}[\\p{L}.]$|^[\\p{L}]$");
    static final Pattern EMAIL = Pattern.compile("^[^\\s@]{1,64}@[^\\s@]+\\.[^\\s@]{2,}$");

    private final HallRules rules;
    private final HallViews views;
    private final PartyHallRepository halls;
    private final PartyHallBookingRepository bookings;
    private final BookingPaymentRepository payments;
    private final CustomerRepository customers;
    private final RateLimiter rateLimiter;
    private final AuditService audit;

    public HallEnquiryService(HallRules rules, HallViews views, PartyHallRepository halls, PartyHallBookingRepository bookings,
                              BookingPaymentRepository payments, CustomerRepository customers, RateLimiter rateLimiter, AuditService audit) {
        this.rules = rules;
        this.views = views;
        this.halls = halls;
        this.bookings = bookings;
        this.payments = payments;
        this.customers = customers;
        this.rateLimiter = rateLimiter;
        this.audit = audit;
    }

    // ------------------------------------------------------------------ public

    /** Only configured values are published; until enquiries open, nothing but the hall name. */
    @Transactional(readOnly = true)
    public HallInfo info() {
        HallRules.Context ctx = rules.load();
        String name = ctx.hall() == null ? null : ctx.hall().getName();
        if (!ctx.open()) return new HallInfo(false, name, null, null, null, List.of(), List.of(), null, null, null, null, null);
        var s = ctx.settings();
        List<WeeklySlot> slots = ctx.hours().stream().map(h -> new WeeklySlot(h.getDayOfWeek(), h.getOpensAt(), h.getClosesAt(), h.isClosesNextDay())).toList();
        return new HallInfo(true, name, ctx.hall().getDescription(), ctx.hall().getMinGuests(), ctx.hall().getMaxGuests(),
                ctx.packages().stream().map(HallViews::pkg).toList(), slots, s.getHallMinNoticeDays(), ctx.earliestDate(),
                s.getHallAdvanceType() == null || s.getHallAdvanceValue() == null ? null : s.getHallAdvanceType().name(),
                s.getHallAdvanceType() == null ? null : money(s.getHallAdvanceValue()), s.getHallCancellationPolicy());
    }

    /** The hall's slots on a date; a slot is unavailable while confirmed or held (unexpired hold). */
    @Transactional(readOnly = true)
    public DateSlots availability(LocalDate date) {
        rateLimiter.consume("hall-availability", RequestContext.clientIp(), 120, Duration.ofMinutes(1));
        HallRules.Context ctx = rules.load();
        if (!ctx.open()) throw unavailable();
        if (date.isBefore(ctx.earliestDate())) {
            throw new FieldValidationException("date", "Please choose a date from " + ctx.earliestDate() + ".");
        }
        List<HallSlot> slots = rules.slots(ctx, date).stream()
                .map(s -> new HallSlot(s.startsAt(), s.endsAt(), s.startsAt().isAfter(ctx.now())
                        && bookings.findHolding(ctx.hall().getId(), s.startsAt(), s.endsAt(), ctx.now()).isEmpty()))
                .toList();
        return new DateSlots(date, slots);
    }

    // ------------------------------------------------------------------ customer

    public record Result(long enquiryNumber, boolean created) {
    }

    @Transactional
    public Result submit(AuthPrincipal me, EnquiryRequest req) {
        rateLimiter.consume("hall-enquiry", me.profileId().toString(), 10, Duration.ofHours(1));
        rateLimiter.consume("hall-enquiry-ip", RequestContext.clientIp(), 30, Duration.ofHours(1));
        HallRules.Context ctx = rules.load();
        if (!ctx.open()) throw unavailable();
        var hall = halls.findByIdForUpdate(ctx.hall().getId()).orElseThrow(HallEnquiryService::unavailable);

        LocalDate date = req.startsAt().atZone(ctx.zone()).toLocalDate();
        var slot = rules.slots(ctx, date).stream().filter(s -> s.startsAt().equals(req.startsAt())).findFirst()
                .orElseThrow(() -> new FieldValidationException("startsAt", "Choose one of the listed time slots."));
        if (date.isBefore(ctx.earliestDate()) || !slot.startsAt().isAfter(ctx.now())) {
            throw new FieldValidationException("eventDate", ctx.settings().getHallMinNoticeDays() == null
                    ? "Please choose a future date." : "Please choose a date from " + ctx.earliestDate() + ".");
        }
        int guests = req.guestCount();
        if (guests > hall.getMaxGuests()) throw new FieldValidationException("guestCount", "The hall holds up to " + hall.getMaxGuests() + " guests.");
        if (hall.getMinGuests() != null && guests < hall.getMinGuests()) {
            throw new FieldValidationException("guestCount", "The hall is for at least " + hall.getMinGuests() + " guests.");
        }
        PartyHallPackage pkg = null;
        if (req.packageId() != null) {
            pkg = ctx.packages().stream().filter(p -> p.getId().equals(req.packageId())).findFirst()
                    .orElseThrow(() -> new FieldValidationException("packageId", "Choose one of the listed packages."));
            if (pkg.getMinGuests() != null && guests < pkg.getMinGuests()) {
                throw new FieldValidationException("guestCount", pkg.getName() + " is for at least " + pkg.getMinGuests() + " guests.");
            }
        }
        String name = req.contactName() == null ? "" : req.contactName().trim().replaceAll("\\s+", " ");
        if (!NAME.matcher(name).matches()) throw new FieldValidationException("contactName", "Please enter a name using letters only.");
        String email = req.contactEmail() == null || req.contactEmail().isBlank() ? null : req.contactEmail().trim().toLowerCase();
        if (email != null && !EMAIL.matcher(email).matches()) throw new FieldValidationException("contactEmail", "Enter a valid email address.");
        PartyEventType type = PartyEventType.valueOf(req.eventType());

        Customer customer = customers.findById(me.profileId())
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "This area is for customers."));
        // One open enquiry per customer and slot: an identical repeat returns the existing enquiry.
        var mine = bookings.findOverlapping(hall.getId(), slot.startsAt(), slot.endsAt(), HallViews.OPEN).stream()
                .filter(b -> b.getCustomer() != null && b.getCustomer().getId().equals(customer.getId())).findFirst();
        if (mine.isPresent()) {
            PartyHallBooking e = mine.get();
            boolean same = e.getEventType() == type && e.getGuestCount() == guests
                    && (e.getSelectedPackage() == null ? pkg == null : pkg != null && e.getSelectedPackage().getId().equals(pkg.getId()));
            if (same) return new Result(e.getEnquiryNumber(), false);
            throw ApiException.conflict("DUPLICATE_ENQUIRY", "You already have an open enquiry for this date and slot (#" + e.getEnquiryNumber() + ").");
        }
        if (!bookings.findHolding(hall.getId(), slot.startsAt(), slot.endsAt(), ctx.now()).isEmpty()) {
            throw ApiException.conflict("SLOT_UNAVAILABLE", "Sorry, the hall is already booked for this slot. Please choose another date or slot.");
        }

        PartyHallBooking b = new PartyHallBooking();
        b.setPartyHall(hall);
        b.setSelectedPackage(pkg);
        b.setCustomer(customer);
        b.setContactName(name);
        b.setContactPhoneE164(customer.getUser().getPhoneE164());
        b.setContactEmail(email);
        b.setEventType(type);
        b.setEventDate(date);
        b.setStartsAt(slot.startsAt());
        b.setEndsAt(slot.endsAt());
        b.setGuestCount(guests);
        b.setBudgetPerPerson(req.budgetPerPerson());
        b.setRequirements(req.requirements() == null || req.requirements().isBlank() ? null : req.requirements().trim());
        b.setSource(BookingSource.ONLINE);
        b.transitionTo(PartyHallBookingStatus.REQUESTED, ActorType.CUSTOMER, null, "Enquiry received");
        bookings.saveAndFlush(b);
        if (customer.getFullName() == null || customer.getFullName().isBlank()) customer.setFullName(name);
        audited(AuditActions.HALL_ENQUIRY_CREATED, ActorType.CUSTOMER, me, b);
        return new Result(b.getEnquiryNumber(), true);
    }

    @Transactional(readOnly = true)
    public CustomerEnquiry get(AuthPrincipal me, long enquiryNumber) {
        return views.customer(own(me, enquiryNumber, false), rules.load());
    }

    /** A customer may withdraw an open enquiry while no money has been received (refunds are handled by the restaurant). */
    @Transactional
    public CustomerEnquiry withdraw(AuthPrincipal me, long enquiryNumber) {
        PartyHallBooking b = own(me, enquiryNumber, true);
        if (!HallViews.OPEN.contains(b.getStatus())) {
            throw ApiException.conflict("NOT_WITHDRAWABLE", "This enquiry can no longer be withdrawn online. Please contact the restaurant.");
        }
        if (payments.sumReceived(b.getId()).signum() > 0) {
            throw ApiException.conflict("PAYMENT_RECEIVED", "A payment has been received for this enquiry. Please contact the restaurant.");
        }
        HallRules.Context ctx = rules.load();
        b.setCancelledAt(ctx.now());
        b.setCancellationReason("Withdrawn by customer");
        b.setHoldExpiresAt(null);
        b.transitionTo(PartyHallBookingStatus.CANCELLED, ActorType.CUSTOMER, null, "Withdrawn by customer");
        bookings.flush();
        audited(AuditActions.HALL_ENQUIRY_WITHDRAWN, ActorType.CUSTOMER, me, b);
        return views.customer(b, ctx);
    }

    private PartyHallBooking own(AuthPrincipal me, long n, boolean lock) {
        var found = lock ? bookings.findByEnquiryNumberForUpdate(n) : bookings.findByEnquiryNumber(n);
        return found.filter(b -> b.getCustomer() != null && b.getCustomer().getId().equals(me.profileId()))
                .orElseThrow(() -> ApiException.notFound("Enquiry"));
    }

    private void audited(String action, ActorType actor, AuthPrincipal me, PartyHallBooking b) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("enquiryNumber", b.getEnquiryNumber());
        d.put("status", b.getStatus().name());
        d.put("eventDate", b.getEventDate().toString());
        d.put("guests", b.getGuestCount());
        AuditService.AuditEvent e = AuditService.AuditEvent.of(action, actor, me.userId(), "party_hall_booking", b.getId(), d);
        AfterCommit.run(() -> audit.record(e));
    }

    static ApiException unavailable() {
        return ApiException.conflict("PARTY_HALL_UNAVAILABLE", "Party hall enquiries are not open yet. Please contact the restaurant.");
    }
}
