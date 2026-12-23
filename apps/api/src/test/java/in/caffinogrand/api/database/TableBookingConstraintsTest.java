package in.caffinogrand.api.database;

import in.caffinogrand.api.bookings.domain.RestaurantTable;
import in.caffinogrand.api.bookings.domain.TableBooking;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.bookings.repository.RestaurantTableRepository;
import in.caffinogrand.api.bookings.repository.TableBookingRepository;
import in.caffinogrand.api.bookings.repository.TableBookingTableRepository;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.support.DatabaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static in.caffinogrand.api.bookings.domain.TableBookingStatus.*;
import static org.assertj.core.api.Assertions.assertThat;

/** Tests 3 and 4: duplicate and overlapping table booking prevention at the database level. */
class TableBookingConstraintsTest extends DatabaseIntegrationTest {

    private static final Duration TWO_HOURS = Duration.ofHours(2);

    @Autowired
    TableBookingRepository bookings;
    @Autowired
    TableBookingTableRepository allocations;
    @Autowired
    RestaurantTableRepository tables;

    private RestaurantTable table(String code) {
        return inTx(() -> newTable(code));
    }

    private UUID book(String phone, Instant start, TableBookingStatus status, RestaurantTable... t) {
        return inTx(() -> newBooking(phone, start, start.plus(TWO_HOURS), status, t).getId());
    }

    private void setStatus(UUID bookingId, TableBookingStatus status) {
        inTx(() -> {
            TableBooking b = bookings.findById(bookingId).orElseThrow();
            if (status == CANCELLED) b.setCancelledAt(Instant.now());
            b.transitionTo(status, ActorType.STAFF, null, null);
        });
    }

    @Test
    void overlappingConfirmedBookingsForTheSameTableAreRejected() {
        RestaurantTable t1 = table("T1");
        book("+919000000001", T0, CONFIRMED, t1);

        assertViolates("ex_tbt_no_overlap",
                () -> book("+919000000002", T0.plus(Duration.ofMinutes(90)), CONFIRMED, t1));
        assertThat(bookings.count()).isEqualTo(1); // the failed booking was rolled back entirely
    }

    @Test
    void sameTimeOnDifferentTablesAndBackToBackOnSameTableAreAllowed() {
        RestaurantTable t1 = table("T1");
        RestaurantTable t2 = table("T2");
        book("+919000000001", T0, CONFIRMED, t1);
        book("+919000000002", T0, CONFIRMED, t2);                 // other table, same time
        book("+919000000003", T0.plus(TWO_HOURS), CONFIRMED, t1); // starts exactly when the first ends

        assertThat(bookings.count()).isEqualTo(3);
    }

    @Test
    void pendingApprovalRequestsDoNotBlockButApprovingAnOverlapFails() {
        RestaurantTable t1 = table("T1");
        book("+919000000001", T0, CONFIRMED, t1);
        UUID pending = book("+919000000002", T0.plusSeconds(1800), PENDING_APPROVAL, t1); // allowed: not blocking

        assertViolates("ex_tbt_no_overlap", () -> setStatus(pending, CONFIRMED));
        assertThat(bookings.findById(pending).orElseThrow().getStatus()).isEqualTo(PENDING_APPROVAL);
        assertThat(jdbc.queryForObject("select count(*) from table_booking_history where booking_id = ?",
                Long.class, pending)).isZero(); // history row rolled back with the failed approval
    }

    @Test
    void cancellingADeclinedOrCompletedBookingReleasesTheTable() {
        RestaurantTable t1 = table("T1");
        UUID first = book("+919000000001", T0, CONFIRMED, t1);
        UUID waiting = book("+919000000002", T0, PENDING_APPROVAL, t1);

        setStatus(first, CANCELLED);
        setStatus(waiting, CONFIRMED); // now succeeds

        assertThat(jdbc.queryForList("select booking_status from table_booking_tables where booking_id = ?",
                String.class, first)).containsExactly("CANCELLED"); // allocation copy follows via ON UPDATE CASCADE

        UUID seated = book("+919000000003", T0.plus(Duration.ofHours(3)), SEATED, t1);
        setStatus(seated, COMPLETED);
        book("+919000000004", T0.plus(Duration.ofHours(3)).plusSeconds(1800), CONFIRMED, t1); // early release
    }

    @Test
    void multiTableBookingIsAllOrNothing() {
        RestaurantTable t1 = table("T1");
        RestaurantTable t2 = table("T2");
        RestaurantTable t3 = table("T3");
        book("+919000000001", T0, CONFIRMED, t3);

        assertViolates("ex_tbt_no_overlap", () -> book("+919000000002", T0, CONFIRMED, t1, t2, t3));
        assertThat(allocations.count()).isEqualTo(1); // no partial allocation of T1/T2 survived

        UUID big = book("+919000000003", T0, CONFIRMED, t1, t2);
        assertThat(allocations.findByBookingId(big)).hasSize(2);
        assertThat(allocations.findBlockedTableIds(List.of(t1.getId(), t2.getId(), t3.getId()),
                T0.plusSeconds(600), T0.plusSeconds(1200)))
                .containsExactlyInAnyOrder(t1.getId(), t2.getId(), t3.getId());
        assertThat(allocations.findBlockedTableIds(List.of(t1.getId()), T0.plus(TWO_HOURS), T0.plus(Duration.ofHours(3))))
                .isEmpty();
    }

    @Test
    void movingABookingIntoAnOccupiedWindowIsRejected() {
        RestaurantTable t1 = table("T1");
        book("+919000000001", T0, CONFIRMED, t1);
        UUID later = book("+919000000002", T0.plus(Duration.ofHours(4)), CONFIRMED, t1);

        assertViolates("ex_tbt_no_overlap", () -> inTx(() -> {
            TableBooking b = bookings.findById(later).orElseThrow();
            b.setStartsAt(T0.plusSeconds(3600));
            b.setEndsAt(T0.plusSeconds(3600).plus(TWO_HOURS));
        }));
    }

    @Test
    void sameGuestCannotSubmitTheSameActiveBookingTwice() {
        book("+919000000001", T0, PENDING_APPROVAL);
        assertViolates("ux_tb_no_duplicate_active", () -> book("+919000000001", T0, PENDING_APPROVAL));

        // Once cancelled, the guest may book that time again.
        UUID first = bookings.findAll().getFirst().getId();
        setStatus(first, CANCELLED);
        book("+919000000001", T0, PENDING_APPROVAL);
    }

    @Test
    void invalidWindowsAndAllocationTamperingAreRejected() {
        RestaurantTable t1 = table("T1");
        assertViolates("ck_tb_window", () -> inTx(() -> newBooking("+919000000001", T0, T0, CONFIRMED, t1)));

        UUID id = book("+919000000002", T0, CONFIRMED, t1);
        // The allocation copy can never disagree with its booking (composite FK).
        assertViolates("fk_tbt_booking_sync", () -> jdbc.update(
                "update table_booking_tables set booking_status = 'CANCELLED' where booking_id = ?", id));
    }

    /**
     * Raw race with no application locking: PostgreSQL still lets exactly one booking through.
     * Losers fail either with the exclusion violation or, when several conflicting inserts are in
     * flight at once, with deadlock_detected (40P01). Both are safe rejections.
     */
    @Test
    void concurrentConfirmationsWithoutLockingStillProduceExactlyOneBooking() throws Exception {
        RestaurantTable t1 = table("T1");
        RaceResult result = race(8, i -> book("+91900000010" + i, T0.plusSeconds(60L * i), CONFIRMED, t1));

        assertThat(result.succeeded()).isEqualTo(1);
        assertThat(result.exclusionViolations() + result.deadlocks()).isEqualTo(7);
        assertThat(blockingAllocations()).isEqualTo(1);
    }

    /**
     * Recommended service pattern: lock the table rows (in id order) before allocating. Attempts are
     * serialised, so every loser gets a clean exclusion violation ("slot just taken"), never a deadlock.
     */
    @Test
    void concurrentConfirmationsWithTableRowLockingAreSerialisedWithoutDeadlocks() throws Exception {
        RestaurantTable t1 = table("T1");
        RaceResult result = race(8, i -> inTx(() -> {
            tables.findAllByIdForUpdate(List.of(t1.getId()));
            newBooking("+91900000020" + i, T0.plusSeconds(60L * i), T0.plusSeconds(60L * i).plus(TWO_HOURS), CONFIRMED, t1);
        }));

        assertThat(result.succeeded()).isEqualTo(1);
        assertThat(result.exclusionViolations()).isEqualTo(7);
        assertThat(result.deadlocks()).isZero();
        assertThat(blockingAllocations()).isEqualTo(1);
    }

    private long blockingAllocations() {
        return jdbc.queryForObject(
                "select count(*) from table_booking_tables where booking_status in ('CONFIRMED','SEATED')", Long.class);
    }

    record RaceResult(int succeeded, int exclusionViolations, int deadlocks) {
    }

    interface Attempt {
        void run(int index);
    }

    static RaceResult race(int attempts, Attempt attempt) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(attempts);
        CountDownLatch go = new CountDownLatch(1);
        AtomicInteger ok = new AtomicInteger();
        AtomicInteger exclusion = new AtomicInteger();
        AtomicInteger deadlock = new AtomicInteger();
        List<Future<?>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < attempts; i++) {
                int index = i;
                futures.add(pool.submit(() -> {
                    go.await();
                    try {
                        attempt.run(index);
                        ok.incrementAndGet();
                    } catch (RuntimeException ex) {
                        String state = sqlState(ex);
                        if ("23P01".equals(state)) exclusion.incrementAndGet();      // exclusion_violation
                        else if ("40P01".equals(state)) deadlock.incrementAndGet();  // deadlock_detected
                        else throw ex;
                    }
                    return null;
                }));
            }
            go.countDown();
            for (Future<?> f : futures) f.get(60, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        return new RaceResult(ok.get(), exclusion.get(), deadlock.get());
    }

    static String sqlState(Throwable ex) {
        for (Throwable t = ex; t != null; t = t.getCause()) {
            if (t instanceof java.sql.SQLException sql && sql.getSQLState() != null) return sql.getSQLState();
        }
        return null;
    }

    @Test
    void lockingQueryReturnsTablesInIdOrder() {
        RestaurantTable a = table("TA");
        RestaurantTable b = table("TB");
        List<RestaurantTable> locked = inTx(() -> tables.findAllByIdForUpdate(List.of(b.getId(), a.getId())));
        // PostgreSQL orders uuid as unsigned bytes, which matches the canonical string order
        // (java.util.UUID.compareTo uses signed longs and can disagree).
        assertThat(locked).extracting(t -> t.getId().toString()).isSorted().hasSize(2);
    }
}
