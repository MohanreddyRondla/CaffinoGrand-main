package in.caffinogrand.api.analytics.service;

import in.caffinogrand.api.analytics.service.ReportPeriods.Resolved;
import in.caffinogrand.api.analytics.web.ReportDtos.Dashboard;
import in.caffinogrand.api.analytics.web.ReportDtos.DashboardBooking;
import in.caffinogrand.api.analytics.web.ReportDtos.DashboardEnquiry;
import in.caffinogrand.api.analytics.web.ReportDtos.DashboardOrder;
import in.caffinogrand.api.common.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static in.caffinogrand.api.analytics.service.ReportService.NOT_BILLED;
import static in.caffinogrand.api.analytics.service.ReportService.RECEIVED;
import static in.caffinogrand.api.analytics.service.ReportService.amount;
import static in.caffinogrand.api.analytics.service.ReportService.instant;
import static in.caffinogrand.api.analytics.service.ReportService.money;
import static in.caffinogrand.api.analytics.service.ReportService.number;

/**
 * Today's figures for the admin overview (Phase 10). "Today" is the restaurant's business date in its
 * own time zone. Every figure is an indexed aggregate in the database; no list is loaded to be counted,
 * and nothing is cached, so the overview always shows what is in the database now.
 *
 * <h2>Definitions (also in docs/REPORTS.md)</h2>
 * <ul>
 *   <li><b>Today's orders</b>: orders placed today, excluding cancelled and rejected ones. An unpaid online
 *       checkout is not an order until its payment is verified.</li>
 *   <li><b>Revenue today</b>: money received today (order and party hall payments captured today, plus party
 *       hall payments staff recorded today) minus refunds completed today. Pending, failed and authorised-only
 *       payments count as nothing. It is money in, not the value of today's orders.</li>
 *   <li><b>Table bookings today</b>: bookings for today that are awaiting approval, confirmed, seated or
 *       completed. Cancelled, declined and no-show bookings are not counted.</li>
 *   <li><b>Open party hall enquiries</b>: enquiries that are new, quoted or holding a date, whatever their date.
 *       Confirmed, completed and lost enquiries are not open.</li>
 * </ul>
 *
 * A section the staff member has no permission for is returned as {@code null} (the screen then shows
 * no figure), never as zero.
 */
@Service
@Transactional(readOnly = true)
public class DashboardService {

    static final int LIST_SIZE = 6;

    private final NamedParameterJdbcTemplate jdbc;
    private final ReportPeriods periods;
    private final Clock clock;

    public DashboardService(NamedParameterJdbcTemplate jdbc, ReportPeriods periods, Clock clock) {
        this.jdbc = jdbc;
        this.periods = periods;
        this.clock = clock;
    }

    public Dashboard today(AuthPrincipal staff) {
        Resolved p = periods.today(periods.zone());
        MapSqlParameterSource q = ReportService.params(p).addValue("limit", LIST_SIZE);
        LocalDate date = p.period().from();

        Long ordersToday = null, activeOrders = null;
        List<DashboardOrder> liveOrders = null;
        if (staff.hasPermission("orders.view")) {
            ordersToday = jdbc.queryForObject("""
                    SELECT count(*) FROM orders WHERE placed_at >= :start AND placed_at < :end AND status NOT IN %s""".formatted(NOT_BILLED),
                    q, Long.class);
            activeOrders = jdbc.queryForObject(
                    "SELECT count(*) FROM orders WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'READY')", q, Long.class);
            liveOrders = jdbc.query("""
                    SELECT o.order_number, o.status, o.fulfilment_type, o.total_amount, o.payment_status, o.placed_at,
                           (SELECT coalesce(sum(quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items
                      FROM orders o WHERE o.status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'READY')
                     ORDER BY o.placed_at DESC LIMIT :limit""", q,
                    (rs, n) -> new DashboardOrder(rs.getLong("order_number"), rs.getString("status"), rs.getString("fulfilment_type"),
                            money(rs.getBigDecimal("total_amount")), rs.getString("payment_status"), rs.getInt("items"), instant(rs, "placed_at")));
        }

        String revenue = null, collected = null, refunded = null;
        if (staff.hasPermission("payments.view")) {
            BigDecimal in = amount(jdbc.queryForObject("""
                    SELECT (SELECT coalesce(sum(amount), 0) FROM payments
                             WHERE status IN %s AND captured_at >= :start AND captured_at < :end)
                         + (SELECT coalesce(sum(amount), 0) FROM booking_payments
                             WHERE payment_id IS NULL AND status = 'RECEIVED' AND received_at >= :start AND received_at < :end)""".formatted(RECEIVED),
                    q, BigDecimal.class));
            BigDecimal out = amount(jdbc.queryForObject("""
                    SELECT coalesce(sum(amount), 0) FROM refunds
                     WHERE status = 'PROCESSED' AND processed_at >= :start AND processed_at < :end""", q, BigDecimal.class));
            collected = money(in);
            refunded = money(out);
            revenue = money(in.subtract(out));
        }

        Long bookingsToday = null, awaitingApproval = null, guestsToday = null;
        List<DashboardBooking> todaysBookings = null;
        if (staff.hasPermission("table_bookings.view")) {
            Map<String, Object> b = jdbc.queryForMap("""
                    SELECT count(*) FILTER (WHERE status IN ('PENDING_APPROVAL', 'CONFIRMED', 'SEATED', 'COMPLETED')) AS bookings,
                           coalesce(sum(party_size) FILTER (WHERE status IN ('CONFIRMED', 'SEATED', 'COMPLETED')), 0) AS guests
                      FROM table_bookings WHERE starts_at >= :start AND starts_at < :end""", q);
            bookingsToday = number(b.get("bookings"));
            guestsToday = number(b.get("guests"));
            awaitingApproval = jdbc.queryForObject(
                    "SELECT count(*) FROM table_bookings WHERE status = 'PENDING_APPROVAL' AND starts_at >= :start", q, Long.class);
            todaysBookings = jdbc.query("""
                    SELECT booking_number, starts_at, party_size, status, guest_name FROM table_bookings
                     WHERE starts_at >= :start AND starts_at < :end AND status IN ('PENDING_APPROVAL', 'CONFIRMED', 'SEATED')
                     ORDER BY starts_at, booking_number LIMIT :limit""", q,
                    (rs, n) -> new DashboardBooking(rs.getLong("booking_number"), instant(rs, "starts_at"), rs.getInt("party_size"),
                            rs.getString("status"), rs.getString("guest_name")));
        }

        Long openEnquiries = null;
        List<DashboardEnquiry> hallEnquiries = null;
        if (staff.hasPermission("party_hall.view")) {
            openEnquiries = jdbc.queryForObject(
                    "SELECT count(*) FROM party_hall_bookings WHERE status IN ('REQUESTED', 'QUOTED', 'APPROVED')", q, Long.class);
            hallEnquiries = jdbc.query("""
                    SELECT enquiry_number, event_date, event_type, guest_count, status, created_at FROM party_hall_bookings
                     WHERE status IN ('REQUESTED', 'QUOTED', 'APPROVED') ORDER BY created_at DESC LIMIT :limit""", q,
                    (rs, n) -> new DashboardEnquiry(rs.getLong("enquiry_number"), rs.getObject("event_date", LocalDate.class),
                            rs.getString("event_type"), rs.getInt("guest_count"), rs.getString("status"), instant(rs, "created_at")));
        }

        return new Dashboard(date, p.zone().getId(), clock.instant(), ordersToday, activeOrders, revenue, collected, refunded,
                bookingsToday, awaitingApproval, guestsToday, openEnquiries, liveOrders, todaysBookings, hallEnquiries);
    }
}
