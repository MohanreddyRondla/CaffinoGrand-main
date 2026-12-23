package in.caffinogrand.api.partyhall.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.partyhall.domain.BookingPayment;
import in.caffinogrand.api.partyhall.domain.BookingPaymentKind;
import in.caffinogrand.api.partyhall.domain.BookingPaymentMethod;
import in.caffinogrand.api.partyhall.domain.BookingPaymentStatus;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus;
import in.caffinogrand.api.partyhall.repository.BookingPaymentRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallRepository;
import in.caffinogrand.api.partyhall.web.HallDtos.Counts;
import in.caffinogrand.api.partyhall.web.HallDtos.EnquiryList;
import in.caffinogrand.api.partyhall.web.HallDtos.PaymentRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.QuoteRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.Requirement;
import in.caffinogrand.api.partyhall.web.HallDtos.StaffEnquiry;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.EntityManager;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static in.caffinogrand.api.partyhall.service.HallRules.money;

/**
 * Staff pipeline for party hall enquiries (Admin – Party Hall). Permissions: party_hall.view to read,
 * party_hall.manage for the pipeline, party_hall.record_payment for money (checked on the controller
 * and again for the actions offered). Transitions:
 *
 * <pre>
 * REQUESTED → QUOTED            send quotation (total + advance required + optional note)
 * QUOTED    → APPROVED          hold the date (customer accepted) until now + hall_hold_hours
 * APPROVED  → QUOTED            release the hold (staff), or automatically when it expires
 * QUOTED / APPROVED → CONFIRMED only when received payments ≥ the advance required (no override)
 * REQUESTED / QUOTED / APPROVED → REJECTED   mark lost (reason)
 * CONFIRMED → CANCELLED (reason) · CONFIRMED → COMPLETED (after the event)
 * </pre>
 *
 * Holding and confirming lock the hall row first and release expired holds inside the same
 * transaction; ex_phb_no_overlap then guarantees a hold or confirmation never overlaps another.
 */
@Service
public class HallStaffService {

    private final HallRules rules;
    private final HallViews views;
    private final PartyHallRepository halls;
    private final PartyHallBookingRepository bookings;
    private final BookingPaymentRepository payments;
    private final AuditService audit;
    private final EntityManager em;
    private final in.caffinogrand.api.payments.repository.PaymentRepository onlinePayments;

    /** Staff actions that change what the customer owes (or whether anything can be paid online). */
    private static final java.util.Set<String> DUE_CHANGES = java.util.Set.of(AuditActions.HALL_QUOTED, AuditActions.HALL_CONFIRMED,
            AuditActions.HALL_LOST, AuditActions.HALL_CANCELLED, AuditActions.HALL_PAYMENT_RECORDED, AuditActions.HALL_PAYMENT_VOIDED);

    public HallStaffService(HallRules rules, HallViews views, PartyHallRepository halls, PartyHallBookingRepository bookings,
                            BookingPaymentRepository payments, AuditService audit, EntityManager em,
                            in.caffinogrand.api.payments.repository.PaymentRepository onlinePayments) {
        this.onlinePayments = onlinePayments;
        this.rules = rules;
        this.views = views;
        this.halls = halls;
        this.bookings = bookings;
        this.payments = payments;
        this.audit = audit;
        this.em = em;
    }

    // ------------------------------------------------------------------ reads

    @Transactional(readOnly = true)
    public EnquiryList list(String filter) {
        HallRules.Context ctx = rules.load();
        String f = filter == null ? "all" : filter.toLowerCase();
        List<PartyHallBooking> all = bookings.findByStatuses(EnumSet.allOf(PartyHallBookingStatus.class));
        List<PartyHallBooking> rows = switch (f) {
            case "all" -> all;
            case "new" -> all.stream().filter(b -> HallViews.stage(b.getStatus()).equals("NEW")).toList();
            case "quoted" -> all.stream().filter(b -> HallViews.stage(b.getStatus()).equals("QUOTED")).toList();
            case "confirmed" -> all.stream().filter(b -> b.getStatus() == PartyHallBookingStatus.CONFIRMED
                    || b.getStatus() == PartyHallBookingStatus.COMPLETED).toList();
            case "lost" -> all.stream().filter(b -> HallViews.LOST.contains(b.getStatus())).toList();
            default -> throw new FieldValidationException("status", "Use all, new, quoted, confirmed or lost.");
        };
        LocalDate monthStart = ctx.today().withDayOfMonth(1);
        int confirmedThisMonth = (int) all.stream().filter(b -> b.getConfirmedAt() != null
                && !b.getConfirmedAt().atZone(ctx.zone()).toLocalDate().isBefore(monthStart)).count();
        Counts counts = new Counts(all.size(), count(all, "NEW"), count(all, "QUOTED"),
                (int) all.stream().filter(b -> b.getStatus() == PartyHallBookingStatus.CONFIRMED || b.getStatus() == PartyHallBookingStatus.COMPLETED).count(),
                count(all, "LOST"), confirmedThisMonth);
        List<Requirement> missing = ctx.missing().stream().map(m -> new Requirement(m.name(), m.message)).toList();
        return new EnquiryList(f, ctx.open(), missing, counts, rows.stream().map(views::row).toList());
    }

    @Transactional(readOnly = true)
    public StaffEnquiry detail(AuthPrincipal staff, long n) {
        return views.staff(staff, find(n, false), rules.load());
    }

    // ------------------------------------------------------------------ pipeline

    @Transactional
    public StaffEnquiry note(AuthPrincipal staff, long n, String note) {
        PartyHallBooking b = find(n, true);
        b.setInternalNote(note == null || note.isBlank() ? null : note.trim());
        return changed(staff, b, AuditActions.HALL_NOTE_UPDATED, Map.of());
    }

    @Transactional
    public StaffEnquiry quote(AuthPrincipal staff, long n, QuoteRequest req) {
        PartyHallBooking b = find(n, true);
        if (!HallViews.OPEN.contains(b.getStatus())) throw invalid(b, "send a quotation for");
        BigDecimal total = req.quotedAmount().setScale(2, RoundingMode.HALF_UP);
        BigDecimal advance = req.advanceRequiredAmount().setScale(2, RoundingMode.HALF_UP);
        if (advance.compareTo(total) > 0) throw new FieldValidationException("advanceRequiredAmount", "The advance cannot be more than the total.");
        BigDecimal paid = payments.sumReceived(b.getId());
        if (paid.compareTo(total) > 0) throw new FieldValidationException("quotedAmount", "The total cannot be less than what has already been paid (" + money(paid) + ").");
        HallRules.Context ctx = rules.load();
        b.setQuotedAmount(total);
        b.setAdvanceRequiredAmount(advance);
        b.setQuotationNote(req.note() == null || req.note().isBlank() ? null : req.note().trim());
        b.setQuotationSentAt(ctx.now());
        if (b.getStatus() == PartyHallBookingStatus.REQUESTED) {
            b.transitionTo(PartyHallBookingStatus.QUOTED, ActorType.STAFF, user(staff), "Quotation sent");
        } else {
            b.transitionTo(b.getStatus(), ActorType.STAFF, user(staff), "Quotation revised");
        }
        return changed(staff, b, AuditActions.HALL_QUOTED, Map.of("quotedAmount", money(total), "advanceRequired", money(advance)));
    }

    /** Temporary hold after the customer accepts the quotation; it expires after the configured hours. */
    @Transactional
    public StaffEnquiry hold(AuthPrincipal staff, long n) {
        HallRules.Context ctx = rules.load();
        lockHallAndReleaseExpired(ctx);
        PartyHallBooking b = find(n, true);
        if (b.getStatus() != PartyHallBookingStatus.QUOTED) throw invalid(b, "hold the date for");
        if (ctx.holdHours() == null) {
            throw ApiException.conflict("HOLD_NOT_CONFIGURED", "Date holds are not available until the owner sets how long a hold lasts.");
        }
        requireFutureAndFree(ctx, b);
        b.setApprovedAt(ctx.now());
        b.setApprovedBy(user(staff));
        b.setHeldBy(user(staff));
        b.setHoldExpiresAt(ctx.now().plus(Duration.ofHours(ctx.holdHours())));
        b.transitionTo(PartyHallBookingStatus.APPROVED, ActorType.STAFF, user(staff), "Date held until " + b.getHoldExpiresAt());
        flushGuarded();
        return changed(staff, b, AuditActions.HALL_HELD, Map.of("holdExpiresAt", b.getHoldExpiresAt().toString()));
    }

    @Transactional
    public StaffEnquiry releaseHold(AuthPrincipal staff, long n) {
        PartyHallBooking b = find(n, true);
        if (b.getStatus() != PartyHallBookingStatus.APPROVED) throw invalid(b, "release the hold of");
        b.setHoldExpiresAt(null);
        b.transitionTo(PartyHallBookingStatus.QUOTED, ActorType.STAFF, user(staff), "Date hold released");
        return changed(staff, b, AuditActions.HALL_HOLD_RELEASED, Map.of());
    }

    /** Confirmation needs the full required advance received. There is no override. */
    @Transactional
    public StaffEnquiry confirm(AuthPrincipal staff, long n) {
        HallRules.Context ctx = rules.load();
        lockHallAndReleaseExpired(ctx);
        PartyHallBooking b = find(n, true);
        if (b.getStatus() != PartyHallBookingStatus.QUOTED && b.getStatus() != PartyHallBookingStatus.APPROVED) throw invalid(b, "confirm");
        if (b.getAdvanceRequiredAmount() == null) throw ApiException.conflict("QUOTATION_REQUIRED", "Send a quotation with the advance required first.");
        BigDecimal paid = payments.sumReceived(b.getId());
        if (paid.compareTo(b.getAdvanceRequiredAmount()) < 0) {
            throw new ApiException(HttpStatus.CONFLICT, "ADVANCE_NOT_RECEIVED", "The full advance of ₹" + money(b.getAdvanceRequiredAmount())
                    + " must be received before confirming (received ₹" + money(paid) + ").");
        }
        requireFutureAndFree(ctx, b);
        b.setConfirmedAt(ctx.now());
        b.setHoldExpiresAt(null);
        b.transitionTo(PartyHallBookingStatus.CONFIRMED, ActorType.STAFF, user(staff), "Confirmed – advance received");
        flushGuarded();
        return changed(staff, b, AuditActions.HALL_CONFIRMED, Map.of("advancePaid", money(paid)));
    }

    @Transactional
    public StaffEnquiry lost(AuthPrincipal staff, long n, String reason) {
        PartyHallBooking b = find(n, true);
        if (!HallViews.OPEN.contains(b.getStatus())) throw invalid(b, "mark as lost");
        b.setRejectedReason(reason.trim());
        b.setHoldExpiresAt(null);
        b.transitionTo(PartyHallBookingStatus.REJECTED, ActorType.STAFF, user(staff), reason.trim());
        return changed(staff, b, AuditActions.HALL_LOST, Map.of());
    }

    @Transactional
    public StaffEnquiry cancel(AuthPrincipal staff, long n, String reason) {
        PartyHallBooking b = find(n, true);
        if (b.getStatus() != PartyHallBookingStatus.CONFIRMED) throw invalid(b, "cancel");
        b.setCancelledAt(rules.load().now());
        b.setCancellationReason(reason.trim());
        b.transitionTo(PartyHallBookingStatus.CANCELLED, ActorType.STAFF, user(staff), reason.trim());
        return changed(staff, b, AuditActions.HALL_CANCELLED, Map.of());
    }

    @Transactional
    public StaffEnquiry complete(AuthPrincipal staff, long n) {
        PartyHallBooking b = find(n, true);
        if (b.getStatus() != PartyHallBookingStatus.CONFIRMED) throw invalid(b, "complete");
        if (b.getEndsAt().isAfter(rules.load().now())) throw ApiException.conflict("TOO_EARLY", "An event can be completed after it has ended.");
        b.transitionTo(PartyHallBookingStatus.COMPLETED, ActorType.STAFF, user(staff), null);
        return changed(staff, b, AuditActions.HALL_COMPLETED, Map.of());
    }

    // ------------------------------------------------------------------ payments (manual; online in Phase 9)

    @Transactional
    public StaffEnquiry recordPayment(AuthPrincipal staff, long n, PaymentRequest req) {
        PartyHallBooking b = find(n, true);
        if (b.getStatus() != PartyHallBookingStatus.QUOTED && b.getStatus() != PartyHallBookingStatus.APPROVED
                && b.getStatus() != PartyHallBookingStatus.CONFIRMED) {
            throw invalid(b, "record a payment for");
        }
        BigDecimal amount = req.amount().setScale(2, RoundingMode.HALF_UP);
        BigDecimal paid = payments.sumReceived(b.getId());
        if (b.getQuotedAmount() != null && paid.add(amount).compareTo(b.getQuotedAmount()) > 0) {
            throw new FieldValidationException("amount", "This would take payments above the quoted total of ₹" + money(b.getQuotedAmount())
                    + " (already received ₹" + money(paid) + ").");
        }
        BookingPaymentMethod method = BookingPaymentMethod.valueOf(req.method());
        String reference = req.reference() == null || req.reference().isBlank() ? null : req.reference().trim();
        if (method != BookingPaymentMethod.CASH && reference == null) {
            throw new FieldValidationException("reference", "Enter the receipt / transaction reference.");
        }
        if (reference != null && payments.referenceInUse(method, reference)) {
            throw ApiException.conflict("DUPLICATE_REFERENCE", "This reference has already been recorded.");
        }
        HallRules.Context ctx = rules.load();
        BookingPayment p = new BookingPayment(b, BookingPaymentKind.valueOf(req.kind()), method, BookingPaymentStatus.RECEIVED, amount);
        p.setCurrency(b.getCurrency());
        p.setReference(reference);
        p.setReceivedAt(ctx.now());
        p.setRecordedBy(user(staff));
        p.setNote(req.note() == null || req.note().isBlank() ? null : req.note().trim());
        try {
            payments.saveAndFlush(p);
        } catch (DataIntegrityViolationException e) {
            if (constraint(e).contains("ux_bp_reference")) throw ApiException.conflict("DUPLICATE_REFERENCE", "This reference has already been recorded.");
            throw e;
        }
        em.refresh(b); // advance_paid_amount is maintained by the database
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("paymentId", p.getId().toString());
        d.put("kind", req.kind());
        d.put("method", req.method());
        d.put("amount", money(amount));
        if (reference != null) d.put("reference", reference);
        return changed(staff, b, AuditActions.HALL_PAYMENT_RECORDED, d);
    }

    @Transactional
    public StaffEnquiry voidPayment(AuthPrincipal staff, long n, UUID paymentId, String reason) {
        PartyHallBooking b = find(n, true);
        BookingPayment p = payments.findById(paymentId).filter(x -> x.getBooking().getId().equals(b.getId()))
                .orElseThrow(() -> ApiException.notFound("Payment"));
        if (p.getStatus() != BookingPaymentStatus.RECEIVED) throw ApiException.conflict("INVALID_TRANSITION", "Only received payments can be voided.");
        if (p.getMethod() == BookingPaymentMethod.RAZORPAY) {
            throw ApiException.conflict("ONLINE_PAYMENT", "Online payments are refunded through the payment provider, not voided.");
        }
        boolean confirmed = b.getStatus() == PartyHallBookingStatus.CONFIRMED || b.getStatus() == PartyHallBookingStatus.COMPLETED;
        if (confirmed && b.getAdvanceRequiredAmount() != null
                && payments.sumReceived(b.getId()).subtract(p.getAmount()).compareTo(b.getAdvanceRequiredAmount()) < 0) {
            throw ApiException.conflict("VOID_WOULD_UNDERPAY", "Voiding this payment would leave a confirmed booking without its full advance.");
        }
        p.setStatus(BookingPaymentStatus.VOIDED);
        p.setVoidedAt(rules.load().now());
        p.setVoidReason(reason.trim());
        payments.saveAndFlush(p);
        em.refresh(b);
        return changed(staff, b, AuditActions.HALL_PAYMENT_VOIDED, Map.of("paymentId", paymentId.toString(), "amount", money(p.getAmount())));
    }

    // ------------------------------------------------------------------ hold expiry

    /**
     * Releases every hold whose time is up (back to QUOTED, slot free again). Run by the scheduler
     * and inside every hold / confirm, so correctness never depends on the scheduler's timing.
     */
    @Transactional
    public int releaseExpiredHolds() {
        return release(rules.load());
    }

    private int release(HallRules.Context ctx) {
        List<PartyHallBooking> expired = bookings.findExpiredHolds(ctx.now());
        List<AuditService.AuditEvent> events = new ArrayList<>();
        for (PartyHallBooking b : expired) {
            em.lock(b, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
            em.refresh(b);
            if (b.getStatus() != PartyHallBookingStatus.APPROVED || b.getHoldExpiresAt() == null || b.getHoldExpiresAt().isAfter(ctx.now())) continue;
            Instant was = b.getHoldExpiresAt();
            b.setHoldExpiresAt(null);
            b.transitionTo(PartyHallBookingStatus.QUOTED, ActorType.SYSTEM, null, "Date hold expired");
            events.add(AuditService.AuditEvent.of(AuditActions.HALL_HOLD_EXPIRED, ActorType.SYSTEM, null, "party_hall_booking", b.getId(),
                    Map.of("enquiryNumber", b.getEnquiryNumber(), "holdExpiredAt", was.toString())));
        }
        bookings.flush();
        events.forEach(e -> AfterCommit.run(() -> audit.record(e)));
        return events.size();
    }

    // ------------------------------------------------------------------ helpers

    private void lockHallAndReleaseExpired(HallRules.Context ctx) {
        if (ctx.hall() == null) throw ApiException.conflict("PARTY_HALL_UNAVAILABLE", "The party hall is not active.");
        halls.findByIdForUpdate(ctx.hall().getId()).orElseThrow();
        release(ctx);
    }

    private void requireFutureAndFree(HallRules.Context ctx, PartyHallBooking b) {
        if (b.getStartsAt() == null || !b.getStartsAt().isAfter(ctx.now())) {
            throw ApiException.conflict("EVENT_PAST", "This event's date and time have already passed.");
        }
        boolean taken = bookings.findHolding(b.getPartyHall().getId(), b.getStartsAt(), b.getEndsAt(), ctx.now()).stream()
                .anyMatch(o -> !o.getId().equals(b.getId()));
        if (taken) throw slotTaken();
    }

    private void flushGuarded() {
        try {
            bookings.flush();
        } catch (DataIntegrityViolationException e) {
            String c = constraint(e);
            if (c.contains("ex_phb_no_overlap")) throw slotTaken();
            if (c.contains("ck_phb_confirm_paid")) throw ApiException.conflict("ADVANCE_NOT_RECEIVED", "The full advance must be received before confirming.");
            throw e;
        }
    }

    private static String constraint(DataIntegrityViolationException e) {
        Throwable t = e;
        while (t != null) {
            if (t instanceof ConstraintViolationException c && c.getConstraintName() != null) return c.getConstraintName();
            t = t.getCause();
        }
        return String.valueOf(e.getMessage());
    }

    static ApiException slotTaken() {
        return ApiException.conflict("SLOT_UNAVAILABLE", "The hall is already held or booked for this slot.");
    }

    private StaffEnquiry changed(AuthPrincipal staff, PartyHallBooking b, String action, Map<String, ?> extra) {
        bookings.flush();
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("enquiryNumber", b.getEnquiryNumber());
        d.put("status", b.getStatus().name());
        d.putAll(extra);
        if (DUE_CHANGES.contains(action)) {
            // The amount due changed: an online checkout opened for the old amount must not be offered any more.
            int closed = onlinePayments.closeOpenHallAttempts(b.getId());
            if (closed > 0) d.put("closedOnlineAttempts", closed);
        }
        AuditService.AuditEvent e = AuditService.AuditEvent.of(action, ActorType.STAFF, staff.userId(), "party_hall_booking", b.getId(), d);
        AfterCommit.run(() -> audit.record(e));
        return views.staff(staff, b, rules.load());
    }

    private int count(List<PartyHallBooking> all, String stage) {
        return (int) all.stream().filter(b -> HallViews.stage(b.getStatus()).equals(stage)).count();
    }

    private PartyHallBooking find(long n, boolean lock) {
        return (lock ? bookings.findByEnquiryNumberForUpdate(n) : bookings.findByEnquiryNumber(n))
                .orElseThrow(() -> ApiException.notFound("Enquiry"));
    }

    private static ApiException invalid(PartyHallBooking b, String action) {
        return ApiException.conflict("INVALID_TRANSITION", "Cannot " + action + " an enquiry that is "
                + b.getStatus().name().toLowerCase().replace('_', ' ') + ".");
    }

    private User user(AuthPrincipal staff) {
        return em.getReference(User.class, staff.userId());
    }
}
