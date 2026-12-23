package in.caffinogrand.api.partyhall.repository;

import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PartyHallBookingRepository extends JpaRepository<PartyHallBooking, UUID> {

    Optional<PartyHallBooking> findByEnquiryNumber(long enquiryNumber);

    List<PartyHallBooking> findByCustomerIdOrderByEventDateDesc(UUID customerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from PartyHallBooking b where b.id = :id")
    Optional<PartyHallBooking> findByIdForUpdate(@Param("id") UUID id);

    /** Same rule as ex_phb_no_overlap: half-open windows, blocking statuses only. */
    @Query(value = """
            select exists(
              select 1 from party_hall_bookings b
               where b.party_hall_id = :hallId
                 and b.status in ('APPROVED', 'CONFIRMED', 'COMPLETED')
                 and (cast(:excludeId as uuid) is null or b.id <> cast(:excludeId as uuid))
                 and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(cast(:from as timestamptz), cast(:to as timestamptz), '[)'))
            """, nativeQuery = true)
    boolean existsBlockingOverlap(@Param("hallId") UUID hallId, @Param("from") Instant from, @Param("to") Instant to,
                                  @Param("excludeId") UUID excludeId);

    @Query("""
            select b from PartyHallBooking b
             where b.partyHall.id = :hallId and b.eventDate = :date and b.status in :statuses
             order by b.createdAt""")
    List<PartyHallBooking> findForDate(@Param("hallId") UUID hallId, @Param("date") LocalDate date,
                                       @Param("statuses") Collection<PartyHallBookingStatus> statuses);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from PartyHallBooking b where b.enquiryNumber = :n")
    Optional<PartyHallBooking> findByEnquiryNumberForUpdate(@Param("n") long enquiryNumber);

    /** Bookings that hold the hall during [from, to): confirmed / completed, and holds that have not expired. */
    @Query("""
            select b from PartyHallBooking b
             where b.partyHall.id = :hallId and b.startsAt < :to and b.endsAt > :from
               and (b.status in (in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus.CONFIRMED,
                                 in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus.COMPLETED)
                    or (b.status = in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus.APPROVED and b.holdExpiresAt > :now))""")
    List<PartyHallBooking> findHolding(@Param("hallId") UUID hallId, @Param("from") Instant from, @Param("to") Instant to,
                                       @Param("now") Instant now);

    /** Holds whose time has run out (released by the application). */
    @Query("""
            select b from PartyHallBooking b
             where b.status = in.caffinogrand.api.partyhall.domain.PartyHallBookingStatus.APPROVED and b.holdExpiresAt <= :now
             order by b.holdExpiresAt""")
    List<PartyHallBooking> findExpiredHolds(@Param("now") Instant now);

    /** Open enquiries (new, quoted, held) for an overlapping window, for conflict warnings and duplicate checks. */
    @Query("""
            select b from PartyHallBooking b
             where b.partyHall.id = :hallId and b.startsAt < :to and b.endsAt > :from and b.status in :statuses
             order by b.createdAt""")
    List<PartyHallBooking> findOverlapping(@Param("hallId") UUID hallId, @Param("from") Instant from, @Param("to") Instant to,
                                           @Param("statuses") Collection<PartyHallBookingStatus> statuses);

    @Query("select b from PartyHallBooking b where b.status in :statuses order by b.eventDate, b.startsAt, b.enquiryNumber")
    List<PartyHallBooking> findByStatuses(@Param("statuses") Collection<PartyHallBookingStatus> statuses);
}
