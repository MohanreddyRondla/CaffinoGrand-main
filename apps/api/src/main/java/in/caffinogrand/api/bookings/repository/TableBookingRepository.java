package in.caffinogrand.api.bookings.repository;

import in.caffinogrand.api.bookings.domain.TableBooking;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TableBookingRepository extends JpaRepository<TableBooking, UUID> {

    Optional<TableBooking> findByBookingNumber(long bookingNumber);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from TableBooking b where b.id = :id")
    Optional<TableBooking> findByIdForUpdate(@Param("id") UUID id);

    @Query("""
            select b from TableBooking b
             where b.startsAt >= :from and b.startsAt < :to and b.status in :statuses
             order by b.startsAt""")
    List<TableBooking> findInWindow(@Param("from") Instant from, @Param("to") Instant to,
                                    @Param("statuses") Collection<TableBookingStatus> statuses);

    List<TableBooking> findByCustomerIdOrderByStartsAtDesc(UUID customerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from TableBooking b where b.bookingNumber = :n")
    Optional<TableBooking> findByBookingNumberForUpdate(@Param("n") long bookingNumber);

    @Query("""
            select b from TableBooking b
             where b.startsAt >= :from and b.startsAt < :to
             order by b.startsAt, b.bookingNumber""")
    List<TableBooking> findStartingBetween(@Param("from") Instant from, @Param("to") Instant to);

    @Query("""
            select b from TableBooking b
             where b.status = :status and b.startsAt >= :from
             order by b.startsAt, b.bookingNumber""")
    List<TableBooking> findByStatusFrom(@Param("status") TableBookingStatus status, @Param("from") Instant from);

    Optional<TableBooking> findFirstByGuestPhoneE164AndStartsAtAndStatusIn(String phone, Instant startsAt,
                                                                         Collection<TableBookingStatus> statuses);
}
