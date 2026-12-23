package in.caffinogrand.api.bookings.repository;

import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.bookings.domain.TableBookingTable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface TableBookingTableRepository extends JpaRepository<TableBookingTable, UUID> {

    List<TableBookingTable> findByBookingId(UUID bookingId);

    /** Whether the table has ever been given to a booking (any status, past or future). */
    boolean existsByTable_Id(UUID tableId);

    /**
     * Table ids that are already held during [from, to) by a blocking booking.
     * Uses the same rule as the EXCLUDE constraint: half-open intervals, CONFIRMED/SEATED only.
     */
    @Query(value = """
            select distinct a.table_id from table_booking_tables a
             where a.table_id in (:tableIds)
               and a.booking_status in ('CONFIRMED', 'SEATED')
               and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(cast(:from as timestamptz), cast(:to as timestamptz), '[)')
            """, nativeQuery = true)
    List<UUID> findBlockedTableIds(@Param("tableIds") Collection<UUID> tableIds,
                                   @Param("from") Instant from, @Param("to") Instant to);

    /** A table held during [startsAt, endsAt) by a blocking booking. */
    record Block(UUID tableId, Instant startsAt, Instant endsAt) {
        public boolean overlaps(Instant from, Instant to) {
            return startsAt.isBefore(to) && endsAt.isAfter(from);
        }
    }

    /**
     * Blocking allocations overlapping [from, to). A scalar (non-entity) query, so it always reads the
     * current rows rather than possibly stale entities from the persistence context.
     */
    @Query("""
            select new in.caffinogrand.api.bookings.repository.TableBookingTableRepository$Block(a.table.id, a.startsAt, a.endsAt)
              from TableBookingTable a
             where a.bookingStatus in :statuses and a.startsAt < :to and a.endsAt > :from""")
    List<Block> findBlocks(@Param("from") Instant from, @Param("to") Instant to,
                           @Param("statuses") Collection<TableBookingStatus> statuses);

    @Query("select a from TableBookingTable a join fetch a.table where a.booking.id in :bookingIds")
    List<TableBookingTable> findWithTables(@Param("bookingIds") Collection<UUID> bookingIds);
}
