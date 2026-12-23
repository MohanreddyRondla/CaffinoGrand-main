package in.caffinogrand.api.database;

import in.caffinogrand.api.bookings.domain.BookingSource;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.partyhall.domain.*;
import in.caffinogrand.api.partyhall.repository.BookingPaymentRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallRepository;
import in.caffinogrand.api.support.DatabaseIntegrationTest;
import in.caffinogrand.api.users.domain.User;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;



import static in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus.*;
import static org.assertj.core.api.Assertions.assertThat;

/** Test 5: party hall conflicts. Many requests may wait, but only one booking can hold a window. */
class PartyHallBookingConstraintsTest extends DatabaseIntegrationTest {

    private static final Duration FIVE_HOURS = Duration.ofHours(5);

    @Autowired
    PartyHallRepository halls;
    @Autowired
    PartyHallBookingRepository hallBookings;
    @Autowired
    BookingPaymentRepository bookingPayments;

    private PartyHall hall() {
        return halls.findByActiveTrue().getFirst(); // the seeded placeholder hall
    }

    private UUID request(String phone, Instant start, PartyHallBookingStatus status) {
        UUID hallId = hall().getId();
        return inTx(() -> {
            PartyHallBooking b = new PartyHallBooking();
            b.setPartyHall(em.getReference(PartyHall.class, hallId));
            b.setContactName("Guest");
            b.setContactPhoneE164(phone);
            b.setEventType(PartyEventType.BIRTHDAY);
            b.setEventDate(LocalDate.of(2030, 1, 10));
            b.setStartsAt(start);
            b.setEndsAt(start == null ? null : start.plus(FIVE_HOURS));
            b.setGuestCount(50);
            b.setSource(BookingSource.ONLINE);
            b.setStatus(status);
            if (status == CANCELLED) b.setCancelledAt(Instant.now());
            em.persist(b);
            return b.getId();
        });
    }

    private void approve(UUID id) {
        inTx(() -> {
            PartyHallBooking b = hallBookings.findByIdForUpdate(id).orElseThrow();
            b.setApprovedAt(Instant.now());
            b.transitionTo(APPROVED, ActorType.STAFF, null, "approved");
        });
    }

    @Test
    void severalOpenRequestsForTheSameSlotAreAllowed() {
        request("+919000000001", T0, REQUESTED);
        request("+919000000002", T0, REQUESTED);
        request("+919000000003", T0, QUOTED);
        request("+919000000004", null, REQUESTED); // date only, no exact window yet
        assertThat(hallBookings.count()).isEqualTo(4);
    }

    @Test
    void onlyOneOverlappingBookingCanBeApproved() {
        UUID a = request("+919000000001", T0, REQUESTED);
        UUID b = request("+919000000002", T0.plus(Duration.ofHours(2)), REQUESTED);

        approve(a);
        assertViolates("ex_phb_no_overlap", () -> approve(b));
        assertThat(hallBookings.findById(b).orElseThrow().getStatus()).isEqualTo(REQUESTED);
        assertThat(hallBookings.existsBlockingOverlap(hall().getId(), T0.plusSeconds(60), T0.plusSeconds(120), null)).isTrue();
        assertThat(hallBookings.existsBlockingOverlap(hall().getId(), T0.plusSeconds(60), T0.plusSeconds(120), a)).isFalse();
    }

    @Test
    void rejectedCancelledAndExpiredBookingsDoNotHoldTheHall() {
        request("+919000000001", T0, REJECTED);
        request("+919000000002", T0, CANCELLED);
        request("+919000000003", T0, EXPIRED);
        UUID d = request("+919000000004", T0, REQUESTED);
        approve(d);

        UUID confirmed = request("+919000000005", T0.plus(FIVE_HOURS), CONFIRMED); // back-to-back is fine
        assertThat(confirmed).isNotNull();
    }

    @Test
    void cancellingAnApprovedBookingFreesTheSlot() {
        UUID a = request("+919000000001", T0, REQUESTED);
        UUID b = request("+919000000002", T0, REQUESTED);
        approve(a);
        inTx(() -> {
            PartyHallBooking booking = hallBookings.findById(a).orElseThrow();
            booking.setCancelledAt(Instant.now());
            booking.transitionTo(CANCELLED, ActorType.CUSTOMER, null, "plans changed");
        });
        approve(b);
        assertThat(jdbc.queryForObject("select count(*) from party_hall_booking_history where booking_id = ?", Long.class, a))
                .isEqualTo(2);
    }

    @Test
    void aBookingCannotHoldTheHallWithoutAnExactWindow() {
        assertViolates("ck_phb_blocking_needs_window", () -> request("+919000000001", null, APPROVED));
    }

    @Test
    void concurrentApprovalsOfOverlappingRequestsLetExactlyOneWin() throws Exception {
        List<UUID> ids = requests(6);
        // Row lock on each booking only: the EXCLUDE constraint alone must resolve the race.
        TableBookingConstraintsTest.RaceResult result = TableBookingConstraintsTest.race(6, i -> approve(ids.get(i)));

        assertThat(result.succeeded()).isEqualTo(1);
        assertThat(result.exclusionViolations() + result.deadlocks()).isEqualTo(5);
        assertThat(approvedCount()).isEqualTo(1);
    }

    @Test
    void concurrentApprovalsWithHallRowLockingAreSerialisedWithoutDeadlocks() throws Exception {
        List<UUID> ids = requests(6);
        UUID hallId = hall().getId();
        TableBookingConstraintsTest.RaceResult result = TableBookingConstraintsTest.race(6, i -> inTx(() -> {
            halls.findByIdForUpdate(hallId); // recommended service pattern
            PartyHallBooking b = hallBookings.findById(ids.get(i)).orElseThrow();
            b.setApprovedAt(Instant.now());
            b.transitionTo(APPROVED, ActorType.STAFF, null, "approved");
        }));

        assertThat(result.succeeded()).isEqualTo(1);
        assertThat(result.exclusionViolations()).isEqualTo(5);
        assertThat(result.deadlocks()).isZero();
        assertThat(approvedCount()).isEqualTo(1);
    }

    private List<UUID> requests(int n) {
        List<UUID> ids = new java.util.ArrayList<>();
        for (int i = 0; i < n; i++) {
            ids.add(request("+91900000020" + i, T0.plusSeconds(600L * i), REQUESTED)); // all overlapping
        }
        return ids;
    }

    private long approvedCount() {
        return jdbc.queryForObject("select count(*) from party_hall_bookings where status = 'APPROVED'", Long.class);
    }

    @Test
    void manualAdvancePaymentsAreTotalledByTheDatabase() {
        UUID id = request("+919000000001", T0, REQUESTED);
        approve(id);
        UUID[] staff = new UUID[1];
        inTx(() -> staff[0] = newStaffUser("manager@example.test").getId());

        UUID first = inTx(() -> {
            BookingPayment p = new BookingPayment(hallBookings.getReferenceById(id), BookingPaymentKind.ADVANCE,
                    BookingPaymentMethod.UPI_MANUAL, BookingPaymentStatus.RECEIVED, new BigDecimal("5000.00"));
            p.setReceivedAt(Instant.now());
            p.setRecordedBy(em.getReference(User.class, staff[0]));
            p.setReference("UTR123");
            em.persist(p);
            return p.getId();
        });
        inTx(() -> {
            BookingPayment p = new BookingPayment(hallBookings.getReferenceById(id), BookingPaymentKind.ADVANCE,
                    BookingPaymentMethod.CASH, BookingPaymentStatus.RECEIVED, new BigDecimal("2500.50"));
            p.setReceivedAt(Instant.now());
            p.setRecordedBy(em.getReference(User.class, staff[0]));
            em.persist(p);
        });
        assertThat(hallBookings.findById(id).orElseThrow().getAdvancePaidAmount()).isEqualByComparingTo("7500.50");

        inTx(() -> {
            BookingPayment p = bookingPayments.findById(first).orElseThrow();
            p.setStatus(BookingPaymentStatus.VOIDED);
            p.setVoidedAt(Instant.now());
            p.setVoidReason("entered twice");
        });
        assertThat(hallBookings.findById(id).orElseThrow().getAdvancePaidAmount()).isEqualByComparingTo("2500.50");
    }

    @Test
    void manualPaymentMustRecordWhoReceivedItAndReferencesAreUnique() {
        UUID id = request("+919000000001", T0, REQUESTED);
        assertViolates("ck_bp_manual_received", () -> inTx(() -> em.persist(new BookingPayment(
                hallBookings.getReferenceById(id), BookingPaymentKind.ADVANCE, BookingPaymentMethod.CASH,
                BookingPaymentStatus.RECEIVED, new BigDecimal("100.00")))));

        assertViolates("ck_bp_razorpay_link", () -> inTx(() -> em.persist(new BookingPayment(
                hallBookings.getReferenceById(id), BookingPaymentKind.ADVANCE, BookingPaymentMethod.RAZORPAY,
                BookingPaymentStatus.PENDING, new BigDecimal("100.00")))));

        inTx(() -> {
            BookingPayment p = new BookingPayment(hallBookings.getReferenceById(id), BookingPaymentKind.ADVANCE,
                    BookingPaymentMethod.BANK_TRANSFER, BookingPaymentStatus.PENDING, new BigDecimal("100.00"));
            p.setReference("UTR-1");
            em.persist(p);
        });
        assertViolates("ux_bp_reference", () -> inTx(() -> {
            BookingPayment p = new BookingPayment(hallBookings.getReferenceById(id), BookingPaymentKind.ADVANCE,
                    BookingPaymentMethod.BANK_TRANSFER, BookingPaymentStatus.PENDING, new BigDecimal("100.00"));
            p.setReference("UTR-1");
            em.persist(p);
        }));
    }
}
