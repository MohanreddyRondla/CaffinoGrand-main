package in.caffinogrand.api.partyhall.service;

import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.orders.service.OrderViews;
import in.caffinogrand.api.partyhall.domain.BookingPayment;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingHistory;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus;
import in.caffinogrand.api.partyhall.domain.PartyHallPackage;
import in.caffinogrand.api.partyhall.repository.BookingPaymentRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.partyhall.web.HallDtos.Conflict;
import in.caffinogrand.api.partyhall.web.HallDtos.CustomerEnquiry;
import in.caffinogrand.api.partyhall.web.HallDtos.EnquiryRow;
import in.caffinogrand.api.partyhall.web.HallDtos.PackageDto;
import in.caffinogrand.api.partyhall.web.HallDtos.PaymentRecord;
import in.caffinogrand.api.payments.service.OnlinePaymentService;
import in.caffinogrand.api.payments.web.PaymentDtos.HallPaymentLine;
import in.caffinogrand.api.partyhall.web.HallDtos.Quotation;
import in.caffinogrand.api.partyhall.web.HallDtos.StaffEnquiry;
import in.caffinogrand.api.partyhall.web.HallDtos.TimelineEntry;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import static in.caffinogrand.api.partyhall.service.HallRules.money;

/** Maps party hall enquiries to API views and works out the staff actions allowed now. */
@Component
public class HallViews {

    static final Set<PartyHallBookingStatus> OPEN = EnumSet.of(PartyHallBookingStatus.REQUESTED, PartyHallBookingStatus.QUOTED,
            PartyHallBookingStatus.APPROVED);
    static final Set<PartyHallBookingStatus> LOST = EnumSet.of(PartyHallBookingStatus.REJECTED, PartyHallBookingStatus.CANCELLED,
            PartyHallBookingStatus.EXPIRED);

    private final BookingPaymentRepository payments;
    private final PartyHallBookingRepository bookings;
    private final OrderViews orderViews;
    private final OnlinePaymentService online;

    public HallViews(BookingPaymentRepository payments, PartyHallBookingRepository bookings, OrderViews orderViews,
                     OnlinePaymentService online) {
        this.online = online;
        this.payments = payments;
        this.bookings = bookings;
        this.orderViews = orderViews;
    }

    /** Design stages: New → Quotation sent (incl. date held) → Confirmed → (Completed) / Lost. */
    public static String stage(PartyHallBookingStatus s) {
        return switch (s) {
            case REQUESTED -> "NEW";
            case QUOTED, APPROVED -> "QUOTED";
            case CONFIRMED -> "CONFIRMED";
            case COMPLETED -> "COMPLETED";
            case REJECTED, CANCELLED, EXPIRED -> "LOST";
        };
    }

    public static PackageDto pkg(PartyHallPackage p) {
        List<String> inclusions = p.getInclusions() == null ? List.of()
                : Arrays.stream(p.getInclusions().split("\\R")).map(String::trim).filter(x -> !x.isEmpty()).toList();
        return new PackageDto(p.getId(), p.getName(), p.getDescription(), inclusions, money(p.getPricePerPerson()), p.getMinGuests(),
                p.isActive(), p.getSortOrder());
    }

    /** Package price × guests, when the package has a price. An estimate only, never a quotation. */
    public static BigDecimal estimate(PartyHallBooking b) {
        PartyHallPackage p = b.getSelectedPackage();
        if (p == null || p.getPricePerPerson() == null) return null;
        return p.getPricePerPerson().multiply(BigDecimal.valueOf(b.getGuestCount()));
    }

    Quotation quotation(PartyHallBooking b) {
        if (b.getQuotedAmount() == null) return null;
        return new Quotation(money(b.getQuotedAmount()), money(b.getAdvanceRequiredAmount()), money(payments.sumReceived(b.getId())),
                b.getQuotationNote(), b.getQuotationSentAt(), b.getStatus() == PartyHallBookingStatus.APPROVED ? b.getHoldExpiresAt() : null);
    }

    public CustomerEnquiry customer(PartyHallBooking b, HallRules.Context ctx) {
        PartyHallPackage p = b.getSelectedPackage();
        boolean noMoneyTaken = payments.sumReceived(b.getId()).signum() == 0;
        return new CustomerEnquiry(b.getEnquiryNumber(), b.getStatus().name(), b.getEventType().name(), b.getEventDate(),
                b.getStartsAt(), b.getEndsAt(), b.getGuestCount(), p == null ? null : p.getName(), p == null ? null : money(p.getPricePerPerson()),
                money(estimate(b)), money(b.getBudgetPerPerson()), b.getContactName(), b.getContactPhoneE164(), b.getContactEmail(),
                b.getRequirements(), quotation(b), b.getRejectedReason(), ctx.settings().getHallCancellationPolicy(),
                OPEN.contains(b.getStatus()) && noMoneyTaken, timeline(b), online.hallOption(b),
                payments.findByBookingIdOrderByCreatedAtAsc(b.getId()).stream()
                        .filter(x -> x.getStatus() == in.caffinogrand.api.partyhall.domain.BookingPaymentStatus.RECEIVED)
                        .map(x -> new HallPaymentLine(x.getKind().name(), x.getMethod().name(), x.getStatus().name(), money(x.getAmount()),
                                money(x.getRefundedAmount()), x.getReceivedAt())).toList());
    }

    public EnquiryRow row(PartyHallBooking b) {
        return new EnquiryRow(b.getEnquiryNumber(), b.getStatus().name(), stage(b.getStatus()), b.getEventType().name(), b.getContactName(),
                b.getContactPhoneE164(), b.getEventDate(), b.getStartsAt(), b.getEndsAt(), b.getGuestCount(),
                b.getStatus() == PartyHallBookingStatus.APPROVED ? b.getHoldExpiresAt() : null,
                money(b.getQuotedAmount()), money(b.getAdvanceRequiredAmount()), money(b.getAdvancePaidAmount()));
    }

    public StaffEnquiry staff(AuthPrincipal staff, PartyHallBooking b, HallRules.Context ctx) {
        PartyHallPackage p = b.getSelectedPackage();
        List<PaymentRecord> paymentRecords = payments.findByBookingIdOrderByCreatedAtAsc(b.getId()).stream().map(this::payment).toList();
        List<Conflict> conflicts = b.getStartsAt() == null ? List.of()
                : bookings.findOverlapping(b.getPartyHall().getId(), b.getStartsAt(), b.getEndsAt(),
                        EnumSet.of(PartyHallBookingStatus.REQUESTED, PartyHallBookingStatus.QUOTED, PartyHallBookingStatus.APPROVED,
                                PartyHallBookingStatus.CONFIRMED)).stream()
                .filter(o -> !o.getId().equals(b.getId()))
                .map(o -> new Conflict(o.getEnquiryNumber(), o.getStatus().name(), o.getContactName(),
                        o.getStatus() == PartyHallBookingStatus.APPROVED ? o.getHoldExpiresAt() : null))
                .toList();
        var s = ctx.settings();
        String rule = s.getHallAdvanceType() == null || s.getHallAdvanceValue() == null ? null
                : s.getHallAdvanceType().name() + ":" + money(s.getHallAdvanceValue());
        return new StaffEnquiry(b.getEnquiryNumber(), b.getStatus().name(), stage(b.getStatus()), b.getSource().name(), b.getEventType().name(),
                b.getEventDate(), b.getStartsAt(), b.getEndsAt(), b.getGuestCount(), p == null ? null : p.getName(),
                p == null ? null : money(p.getPricePerPerson()), money(estimate(b)), money(b.getBudgetPerPerson()), b.getContactName(),
                b.getContactPhoneE164(), b.getContactEmail(), b.getRequirements(), b.getInternalNote(), quotation(b), rule,
                ctx.holdHours(), b.getRejectedReason(), b.getCancellationReason(), b.getCreatedAt(), paymentRecords, conflicts,
                timeline(b), allowedActions(staff, b, ctx, conflicts), online.hallInProgress(b));
    }

    PaymentRecord payment(BookingPayment p) {
        return new PaymentRecord(p.getId(), p.getKind().name(), p.getMethod().name(), p.getStatus().name(), money(p.getAmount()),
                p.getReference(), p.getReceivedAt(), orderViews.staffName(p.getRecordedBy()), p.getNote(), p.getVoidedAt(), p.getVoidReason(),
                money(p.getRefundedAmount()), p.getPayment() == null ? null : p.getPayment().getId());
    }

    static List<TimelineEntry> timeline(PartyHallBooking b) {
        List<TimelineEntry> out = new ArrayList<>();
        for (PartyHallBookingHistory h : b.getHistory()) out.add(new TimelineEntry(h.getToStatus().name(), h.getCreatedAt(), h.getNote()));
        return out;
    }

    /** Actions offered now; the API applies the same rules again when the action is taken. */
    List<String> allowedActions(AuthPrincipal staff, PartyHallBooking b, HallRules.Context ctx, List<Conflict> conflicts) {
        List<String> out = new ArrayList<>();
        boolean manage = staff.hasPermission("party_hall.manage");
        boolean pay = staff.hasPermission("party_hall.record_payment");
        PartyHallBookingStatus s = b.getStatus();
        boolean otherHolds = conflicts.stream().anyMatch(c -> c.status().equals("CONFIRMED")
                || (c.status().equals("APPROVED") && c.holdExpiresAt() != null && c.holdExpiresAt().isAfter(ctx.now())));
        boolean paidEnough = b.getAdvanceRequiredAmount() != null
                && payments.sumReceived(b.getId()).compareTo(b.getAdvanceRequiredAmount()) >= 0;
        boolean future = b.getStartsAt() != null && b.getStartsAt().isAfter(ctx.now());
        if (manage) {
            out.add("NOTE");
            if (OPEN.contains(s)) out.add("QUOTE");
            if (s == PartyHallBookingStatus.QUOTED && ctx.holdHours() != null && !otherHolds && future) out.add("HOLD");
            if (s == PartyHallBookingStatus.APPROVED) out.add("RELEASE_HOLD");
            if ((s == PartyHallBookingStatus.QUOTED || s == PartyHallBookingStatus.APPROVED) && paidEnough && !otherHolds && future) out.add("CONFIRM");
            if (OPEN.contains(s)) out.add("LOST");
            if (s == PartyHallBookingStatus.CONFIRMED) out.add("CANCEL");
            if (s == PartyHallBookingStatus.CONFIRMED && b.getEndsAt() != null && !b.getEndsAt().isAfter(ctx.now())) out.add("COMPLETE");
        }
        if (pay && (s == PartyHallBookingStatus.QUOTED || s == PartyHallBookingStatus.APPROVED || s == PartyHallBookingStatus.CONFIRMED)) {
            out.add("RECORD_PAYMENT");
        }
        return out;
    }
}
