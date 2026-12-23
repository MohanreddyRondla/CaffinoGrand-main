package in.caffinogrand.api.analytics.service;

import in.caffinogrand.api.analytics.service.ReportPeriods.Resolved;
import in.caffinogrand.api.analytics.web.ReportDtos.BookingDay;
import in.caffinogrand.api.analytics.web.ReportDtos.Breakdown;
import in.caffinogrand.api.analytics.web.ReportDtos.DailySales;
import in.caffinogrand.api.analytics.web.ReportDtos.DishSales;
import in.caffinogrand.api.analytics.web.ReportDtos.MenuReport;
import in.caffinogrand.api.analytics.web.ReportDtos.OrderReport;
import in.caffinogrand.api.analytics.web.ReportDtos.PartyHallReport;
import in.caffinogrand.api.analytics.web.ReportDtos.PaymentReport;
import in.caffinogrand.api.analytics.web.ReportDtos.Reconciliation;
import in.caffinogrand.api.analytics.web.ReportDtos.Reports;
import in.caffinogrand.api.analytics.web.ReportDtos.SalesReport;
import in.caffinogrand.api.analytics.web.ReportDtos.StatusCount;
import in.caffinogrand.api.analytics.web.ReportDtos.TableBookingReport;
import in.caffinogrand.api.analytics.web.ReportDtos.UnsoldDish;
import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.util.Csv;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Reports and analytics (Phase 10). Every figure is an aggregate computed by PostgreSQL over the real
 * order, booking, enquiry, payment and refund rows; nothing is estimated, cached or stored twice.
 *
 * <h2>Definitions (also in docs/REPORTS.md)</h2>
 * <ul>
 *   <li><b>Period</b>: whole days in the restaurant's time zone, both ends included.</li>
 *   <li><b>An order belongs to the day it was placed</b> ({@code placed_at}). A checkout that was never
 *       paid has no {@code placed_at} and is not an order.</li>
 *   <li><b>Billed orders</b>: placed orders that were not cancelled or rejected.</li>
 *   <li><b>Gross sales</b> = items + GST + packaging of billed orders. <b>Discounts</b> = their coupon discounts.
 *       <b>Net sales</b> = gross − discounts (what the orders came to). Net sales is <em>not</em> money received.</li>
 *   <li><b>Collected</b> = payments whose money was received in the period ({@code captured_at}; states CAPTURED,
 *       PARTIALLY_REFUNDED, REFUNDED). Pending, authorised-only, failed and closed attempts count as nothing.</li>
 *   <li><b>Refunds</b> = refunds completed in the period ({@code status = PROCESSED}, by {@code processed_at}),
 *       taken from the refund rows only. The payment's own "refunded so far" total is never added on top,
 *       so no refund is counted twice.</li>
 *   <li><b>Net collected</b> = collected − refunds.</li>
 *   <li><b>Average order value</b> = net sales ÷ billed orders.</li>
 *   <li><b>A table booking belongs to the day of the booking</b> ({@code starts_at}), an enquiry to the day it was received.</li>
 *   <li>Party hall money comes from the hall payment rows (received, less their refunds); online hall payments are
 *       counted once, through those rows.</li>
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class ReportService {

    /** Payment states in which money has been received. */
    static final String RECEIVED = "('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED')";
    /** Order states that are not billed. */
    static final String NOT_BILLED = "('CANCELLED', 'REJECTED')";
    static final int TOP_DISHES = 10;
    static final int UNSOLD_LIMIT = 50;
    static final int EXPORT_LIMIT = 50_000;

    public enum Export { SALES, ORDERS, MENU, TABLE_BOOKINGS, PARTY_HALL, PAYMENTS }

    private final NamedParameterJdbcTemplate jdbc;
    private final ReportPeriods periods;
    private final AuditService audit;

    public ReportService(NamedParameterJdbcTemplate jdbc, ReportPeriods periods, AuditService audit) {
        this.jdbc = jdbc;
        this.periods = periods;
        this.audit = audit;
    }

    // ------------------------------------------------------------------ all reports for a period

    public Reports reports(AuthPrincipal staff, String range, LocalDate from, LocalDate to) {
        Resolved p = periods.resolve(range, from, to);
        MapSqlParameterSource q = params(p);
        return new Reports(p.period(), sales(q), orders(q), menu(q), tableBookings(q), partyHall(q),
                staff.hasPermission("payments.view") ? payments(q) : null);
    }

    static MapSqlParameterSource params(Resolved p) {
        return new MapSqlParameterSource()
                .addValue("start", OffsetDateTime.ofInstant(p.start(), ZoneOffset.UTC))
                .addValue("end", OffsetDateTime.ofInstant(p.end(), ZoneOffset.UTC))
                .addValue("zone", p.zone().getId())
                .addValue("from", p.period().from())
                .addValue("to", p.period().to());
    }

    // ------------------------------------------------------------------ sales

    SalesReport sales(MapSqlParameterSource q) {
        Map<String, Object> t = jdbc.queryForMap("""
                SELECT count(*) AS orders,
                       count(*) FILTER (WHERE status NOT IN %1$s) AS billed,
                       coalesce(sum(subtotal_amount + tax_amount + packaging_amount) FILTER (WHERE status NOT IN %1$s), 0) AS gross,
                       coalesce(sum(discount_amount) FILTER (WHERE status NOT IN %1$s), 0) AS discounts,
                       coalesce(sum(total_amount) FILTER (WHERE status NOT IN %1$s), 0) AS net
                  FROM orders WHERE placed_at >= :start AND placed_at < :end""".formatted(NOT_BILLED), q);
        BigDecimal collected = amount(jdbc.queryForObject("""
                SELECT coalesce(sum(amount), 0) FROM payments
                 WHERE purpose = 'ORDER' AND status IN %s AND captured_at >= :start AND captured_at < :end""".formatted(RECEIVED), q, BigDecimal.class));
        BigDecimal refunds = amount(jdbc.queryForObject("""
                SELECT coalesce(sum(r.amount), 0) FROM refunds r JOIN payments p ON p.id = r.payment_id
                 WHERE p.purpose = 'ORDER' AND r.status = 'PROCESSED' AND r.processed_at >= :start AND r.processed_at < :end""", q, BigDecimal.class));
        long billed = number(t.get("billed"));
        BigDecimal net = amount((BigDecimal) t.get("net"));
        List<Breakdown> byType = jdbc.query("""
                SELECT fulfilment_type AS k, count(*) AS n, coalesce(sum(total_amount), 0) AS a FROM orders
                 WHERE placed_at >= :start AND placed_at < :end AND status NOT IN %s
                 GROUP BY fulfilment_type ORDER BY n DESC, k""".formatted(NOT_BILLED), q, ReportService::breakdown);
        List<Breakdown> byMethod = jdbc.query("""
                SELECT method AS k, count(*) AS n, coalesce(sum(amount), 0) AS a FROM payments
                 WHERE purpose = 'ORDER' AND status IN %s AND captured_at >= :start AND captured_at < :end
                 GROUP BY method ORDER BY a DESC, k""".formatted(RECEIVED), q, ReportService::breakdown);
        List<DailySales> daily = jdbc.query("""
                WITH days AS (
                    SELECT CAST(d AS date) AS day FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') d
                ), o AS (
                    SELECT CAST(placed_at AT TIME ZONE :zone AS date) AS day, count(*) AS orders,
                           coalesce(sum(total_amount) FILTER (WHERE status NOT IN %1$s), 0) AS net
                      FROM orders WHERE placed_at >= :start AND placed_at < :end GROUP BY 1
                ), c AS (
                    SELECT CAST(captured_at AT TIME ZONE :zone AS date) AS day, sum(amount) AS collected
                      FROM payments WHERE purpose = 'ORDER' AND status IN %2$s AND captured_at >= :start AND captured_at < :end GROUP BY 1
                ), r AS (
                    SELECT CAST(r.processed_at AT TIME ZONE :zone AS date) AS day, sum(r.amount) AS refunds
                      FROM refunds r JOIN payments p ON p.id = r.payment_id
                     WHERE p.purpose = 'ORDER' AND r.status = 'PROCESSED' AND r.processed_at >= :start AND r.processed_at < :end GROUP BY 1
                )
                SELECT days.day, coalesce(o.orders, 0) AS orders, coalesce(o.net, 0) AS net, coalesce(c.collected, 0) AS collected,
                       coalesce(r.refunds, 0) AS refunds
                  FROM days LEFT JOIN o ON o.day = days.day LEFT JOIN c ON c.day = days.day LEFT JOIN r ON r.day = days.day
                 ORDER BY days.day""".formatted(NOT_BILLED, RECEIVED), q,
                (rs, n) -> new DailySales(rs.getObject("day", LocalDate.class), rs.getLong("orders"), money(rs.getBigDecimal("net")),
                        money(rs.getBigDecimal("collected")), money(rs.getBigDecimal("refunds"))));
        return new SalesReport(number(t.get("orders")), billed, money((BigDecimal) t.get("gross")), money((BigDecimal) t.get("discounts")),
                money(net), money(collected), money(refunds), money(collected.subtract(refunds)), average(net, billed), byType, byMethod, daily);
    }

    // ------------------------------------------------------------------ orders

    OrderReport orders(MapSqlParameterSource q) {
        List<StatusCount> byStatus = jdbc.query("""
                SELECT status, count(*) AS n FROM orders WHERE placed_at >= :start AND placed_at < :end
                 GROUP BY status ORDER BY n DESC, status""", q, (rs, n) -> new StatusCount(rs.getString("status"), rs.getLong("n")));
        long total = byStatus.stream().mapToLong(StatusCount::count).sum();
        long completed = count(byStatus, "COMPLETED"), cancelled = count(byStatus, "CANCELLED"), rejected = count(byStatus, "REJECTED");
        List<Breakdown> byPickup = jdbc.query("""
                SELECT fulfilment_type AS k, count(*) AS n, coalesce(sum(total_amount) FILTER (WHERE status NOT IN %s), 0) AS a FROM orders
                 WHERE placed_at >= :start AND placed_at < :end GROUP BY fulfilment_type ORDER BY n DESC, k""".formatted(NOT_BILLED), q,
                ReportService::breakdown);
        Map<String, Object> billed = jdbc.queryForMap("""
                SELECT count(*) AS n, coalesce(sum(total_amount), 0) AS a FROM orders
                 WHERE placed_at >= :start AND placed_at < :end AND status NOT IN %s""".formatted(NOT_BILLED), q);
        return new OrderReport(total, completed, cancelled, rejected, total - completed - cancelled - rejected, byStatus, byPickup,
                average(amount((BigDecimal) billed.get("a")), number(billed.get("n"))), dishes(q, TOP_DISHES));
    }

    /** Dishes on billed orders, best seller first. A renamed dish is one row (grouped by the dish, shown under its current name). */
    private List<DishSales> dishes(MapSqlParameterSource q, int limit) {
        return jdbc.query("""
                SELECT coalesce(max(mi.name), max(oi.item_name)) AS name, coalesce(max(fc.name), 'No longer on the menu') AS category,
                       sum(oi.quantity) AS qty, sum(oi.line_total) AS sales
                  FROM order_items oi JOIN orders o ON o.id = oi.order_id
                  LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
                  LEFT JOIN food_categories fc ON fc.id = mi.category_id
                 WHERE o.placed_at >= :start AND o.placed_at < :end AND o.status NOT IN %s
                 GROUP BY coalesce(CAST(oi.menu_item_id AS text), oi.item_name)
                 ORDER BY qty DESC, sales DESC, name LIMIT :limit""".formatted(NOT_BILLED),
                new MapSqlParameterSource(q.getValues()).addValue("limit", limit),
                (rs, n) -> new DishSales(rs.getString("name"), rs.getString("category"), rs.getLong("qty"), money(rs.getBigDecimal("sales"))));
    }

    // ------------------------------------------------------------------ menu

    MenuReport menu(MapSqlParameterSource q) {
        Long sold = jdbc.queryForObject("""
                SELECT coalesce(sum(oi.quantity), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
                 WHERE o.placed_at >= :start AND o.placed_at < :end AND o.status NOT IN %s""".formatted(NOT_BILLED), q, Long.class);
        List<Breakdown> byCategory = jdbc.query("""
                SELECT coalesce(fc.name, 'No longer on the menu') AS k, sum(oi.quantity) AS n, sum(oi.line_total) AS a
                  FROM order_items oi JOIN orders o ON o.id = oi.order_id
                  LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
                  LEFT JOIN food_categories fc ON fc.id = mi.category_id
                 WHERE o.placed_at >= :start AND o.placed_at < :end AND o.status NOT IN %s
                 GROUP BY coalesce(fc.name, 'No longer on the menu') ORDER BY a DESC, k""".formatted(NOT_BILLED), q, ReportService::breakdown);
        String unsold = """
                  FROM menu_items mi JOIN food_categories fc ON fc.id = mi.category_id
                 WHERE mi.archived_at IS NULL
                   AND NOT EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                                    WHERE oi.menu_item_id = mi.id AND o.placed_at >= :start AND o.placed_at < :end
                                      AND o.status NOT IN %s)""".formatted(NOT_BILLED);
        Long unsoldTotal = jdbc.queryForObject("SELECT count(*)" + unsold, q, Long.class);
        List<UnsoldDish> noSales = jdbc.query("SELECT mi.name, fc.name AS category, mi.available" + unsold
                        + " ORDER BY fc.sort_order, fc.name, mi.name LIMIT " + UNSOLD_LIMIT, q,
                (rs, n) -> new UnsoldDish(rs.getString("name"), rs.getString("category"), rs.getBoolean("available")));
        return new MenuReport(dishes(q, TOP_DISHES), sold == null ? 0 : sold, byCategory, noSales, unsoldTotal == null ? 0 : unsoldTotal);
    }

    // ------------------------------------------------------------------ table bookings

    TableBookingReport tableBookings(MapSqlParameterSource q) {
        Map<String, Object> t = jdbc.queryForMap("""
                SELECT count(*) AS total,
                       count(*) FILTER (WHERE status = 'PENDING_APPROVAL') AS pending,
                       count(*) FILTER (WHERE status = 'CONFIRMED') AS confirmed,
                       count(*) FILTER (WHERE status = 'SEATED') AS seated,
                       count(*) FILTER (WHERE status = 'COMPLETED') AS completed,
                       count(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
                       count(*) FILTER (WHERE status = 'DECLINED') AS declined,
                       count(*) FILTER (WHERE status = 'NO_SHOW') AS no_show,
                       coalesce(sum(party_size) FILTER (WHERE status IN ('CONFIRMED', 'SEATED', 'COMPLETED')), 0) AS guests,
                       coalesce(sum(party_size) FILTER (WHERE status IN ('SEATED', 'COMPLETED')), 0) AS served
                  FROM table_bookings WHERE starts_at >= :start AND starts_at < :end""", q);
        List<BookingDay> daily = jdbc.query("""
                WITH days AS (
                    SELECT CAST(d AS date) AS day FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') d
                ), b AS (
                    SELECT CAST(starts_at AT TIME ZONE :zone AS date) AS day,
                           count(*) FILTER (WHERE status IN ('CONFIRMED', 'SEATED', 'COMPLETED')) AS bookings,
                           coalesce(sum(party_size) FILTER (WHERE status IN ('CONFIRMED', 'SEATED', 'COMPLETED')), 0) AS guests
                      FROM table_bookings WHERE starts_at >= :start AND starts_at < :end GROUP BY 1
                )
                SELECT days.day, coalesce(b.bookings, 0) AS bookings, coalesce(b.guests, 0) AS guests
                  FROM days LEFT JOIN b ON b.day = days.day ORDER BY days.day""", q,
                (rs, n) -> new BookingDay(rs.getObject("day", LocalDate.class), rs.getLong("bookings"), rs.getLong("guests")));
        return new TableBookingReport(number(t.get("total")), number(t.get("pending")), number(t.get("confirmed")), number(t.get("seated")),
                number(t.get("completed")), number(t.get("cancelled")), number(t.get("declined")), number(t.get("no_show")),
                number(t.get("guests")), number(t.get("served")), daily);
    }

    // ------------------------------------------------------------------ party hall

    PartyHallReport partyHall(MapSqlParameterSource q) {
        Map<String, Object> t = jdbc.queryForMap("""
                SELECT count(*) AS total,
                       count(*) FILTER (WHERE status = 'REQUESTED') AS new_enquiries,
                       count(*) FILTER (WHERE status = 'QUOTED') AS quoted,
                       count(*) FILTER (WHERE status = 'APPROVED') AS held,
                       count(*) FILTER (WHERE status = 'CONFIRMED') AS confirmed,
                       count(*) FILTER (WHERE status = 'COMPLETED') AS completed,
                       count(*) FILTER (WHERE status IN ('REJECTED', 'CANCELLED', 'EXPIRED')) AS lost
                  FROM party_hall_bookings WHERE created_at >= :start AND created_at < :end""", q);
        BigDecimal received = amount(jdbc.queryForObject("""
                SELECT coalesce(sum(amount - refunded_amount), 0) FROM booking_payments
                 WHERE status = 'RECEIVED' AND received_at >= :start AND received_at < :end""", q, BigDecimal.class));
        Map<String, Object> due = jdbc.queryForMap("""
                SELECT count(*) AS events, coalesce(sum(quoted_amount - advance_paid_amount), 0) AS outstanding
                  FROM party_hall_bookings
                 WHERE status = 'CONFIRMED' AND quoted_amount IS NOT NULL AND quoted_amount > advance_paid_amount""", Map.of());
        return new PartyHallReport(number(t.get("total")), number(t.get("new_enquiries")), number(t.get("quoted")), number(t.get("held")),
                number(t.get("confirmed")), number(t.get("completed")), number(t.get("lost")), money(received),
                money((BigDecimal) due.get("outstanding")), number(due.get("events")));
    }

    // ------------------------------------------------------------------ payments

    PaymentReport payments(MapSqlParameterSource q) {
        // Money received: online and counter payments, plus party hall payments recorded by staff (which have no payment row).
        List<Breakdown> byMethod = jdbc.query("""
                SELECT k, sum(n) AS n, sum(a) AS a FROM (
                    SELECT method AS k, count(*) AS n, sum(amount) AS a FROM payments
                     WHERE status IN %s AND captured_at >= :start AND captured_at < :end GROUP BY method
                    UNION ALL
                    SELECT method, count(*), sum(amount) FROM booking_payments
                     WHERE payment_id IS NULL AND status = 'RECEIVED' AND received_at >= :start AND received_at < :end GROUP BY method
                ) x GROUP BY k ORDER BY a DESC, k""".formatted(RECEIVED), q, ReportService::breakdown);
        long successful = byMethod.stream().mapToLong(Breakdown::count).sum();
        BigDecimal successfulAmount = byMethod.stream().map(b -> new BigDecimal(b.amount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        Map<String, Object> attempts = jdbc.queryForMap("""
                SELECT count(*) FILTER (WHERE status = 'FAILED') AS failed,
                       count(*) FILTER (WHERE status IN ('CREATED', 'AUTHORIZED')) AS pending
                  FROM payments WHERE created_at >= :start AND created_at < :end""", q);
        Map<String, Object> refunds = jdbc.queryForMap("""
                SELECT count(*) FILTER (WHERE status = 'PROCESSED' AND processed_at >= :start AND processed_at < :end) AS done,
                       coalesce(sum(amount) FILTER (WHERE status = 'PROCESSED' AND processed_at >= :start AND processed_at < :end), 0) AS amount,
                       count(*) FILTER (WHERE status = 'PENDING') AS pending,
                       count(*) FILTER (WHERE status = 'FAILED' AND created_at >= :start AND created_at < :end) AS failed
                  FROM refunds""", q);
        List<Reconciliation> last = jdbc.query("""
                SELECT created_at, issue_count, provider_reachable,
                       (SELECT count(*) FROM payment_reconciliation_reports
                         WHERE issue_count > 0 AND created_at >= :start AND created_at < :end) AS with_issues
                  FROM payment_reconciliation_reports ORDER BY created_at DESC LIMIT 1""", q,
                (rs, n) -> new Reconciliation(instant(rs, "created_at"), rs.getLong("issue_count"), rs.getBoolean("provider_reachable"),
                        rs.getLong("with_issues")));
        return new PaymentReport(successful, money(successfulAmount), number(attempts.get("failed")), number(attempts.get("pending")),
                number(refunds.get("done")), money((BigDecimal) refunds.get("amount")), number(refunds.get("pending")),
                number(refunds.get("failed")), byMethod, last.isEmpty() ? new Reconciliation(null, null, null, 0) : last.getFirst());
    }

    // ------------------------------------------------------------------ CSV export

    /**
     * One report as CSV, built on the server for the same period and with the same rules as the screen.
     * Exports carry business figures only: no customer names, phone numbers or provider identifiers.
     * Every cell is protected against spreadsheet formulas, and the export is audited.
     */
    @Transactional
    public String exportCsv(AuthPrincipal staff, Export export, String range, LocalDate from, LocalDate to) {
        if (export == Export.PAYMENTS && !staff.hasPermission("payments.view")) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have access to this resource.");
        }
        Resolved p = periods.resolve(range, from, to);
        MapSqlParameterSource q = new MapSqlParameterSource(params(p).getValues()).addValue("limit", EXPORT_LIMIT);
        DateTimeFormatter stamp = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(p.zone());
        Csv csv = switch (export) {
            case SALES -> {
                Csv c = new Csv("Date", "Orders placed", "Net sales (INR)", "Collected (INR)", "Refunds (INR)", "Net collected (INR)");
                for (DailySales d : sales(q).daily()) {
                    c.row(d.date().toString(), d.orders(), d.netSales(), d.collected(), d.refunds(),
                            money(new BigDecimal(d.collected()).subtract(new BigDecimal(d.refunds()))));
                }
                yield c;
            }
            case ORDERS -> {
                Csv c = new Csv("Order", "Placed", "Status", "Pickup", "Items", "Subtotal (INR)", "GST (INR)", "Packaging (INR)",
                        "Discount (INR)", "Total (INR)", "Payment method", "Payment status");
                jdbc.query("""
                        SELECT o.order_number, o.placed_at, o.status, o.fulfilment_type, o.subtotal_amount, o.tax_amount, o.packaging_amount,
                               o.discount_amount, o.total_amount, o.payment_method, o.payment_status,
                               (SELECT coalesce(sum(quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items
                          FROM orders o WHERE o.placed_at >= :start AND o.placed_at < :end
                         ORDER BY o.placed_at, o.order_number LIMIT :limit""", q, rs -> {
                    c.row("#" + rs.getLong("order_number"), stamp.format(instant(rs, "placed_at")), label(rs.getString("status")),
                            label(rs.getString("fulfilment_type")), rs.getLong("items"), money(rs.getBigDecimal("subtotal_amount")),
                            money(rs.getBigDecimal("tax_amount")), money(rs.getBigDecimal("packaging_amount")),
                            money(rs.getBigDecimal("discount_amount")), money(rs.getBigDecimal("total_amount")),
                            label(rs.getString("payment_method")), label(rs.getString("payment_status")));
                });
                yield c;
            }
            case MENU -> {
                Csv c = new Csv("Dish", "Category", "Quantity sold", "Sales (INR)");
                for (DishSales d : dishes(q, EXPORT_LIMIT)) c.row(d.name(), d.category(), d.quantity(), d.sales());
                yield c;
            }
            case TABLE_BOOKINGS -> {
                Csv c = new Csv("Booking", "Date and time", "Guests", "Status", "Source");
                jdbc.query("""
                        SELECT booking_number, starts_at, party_size, status, source FROM table_bookings
                         WHERE starts_at >= :start AND starts_at < :end ORDER BY starts_at, booking_number LIMIT :limit""", q, rs -> {
                    c.row("#" + rs.getLong("booking_number"), stamp.format(instant(rs, "starts_at")), rs.getInt("party_size"),
                            label(rs.getString("status")), label(rs.getString("source")));
                });
                yield c;
            }
            case PARTY_HALL -> {
                Csv c = new Csv("Enquiry", "Received", "Event date", "Event type", "Guests", "Status", "Quoted (INR)", "Received (INR)");
                jdbc.query("""
                        SELECT enquiry_number, created_at, event_date, event_type, guest_count, status, quoted_amount, advance_paid_amount
                          FROM party_hall_bookings WHERE created_at >= :start AND created_at < :end
                         ORDER BY created_at, enquiry_number LIMIT :limit""", q, rs -> {
                    c.row("#" + rs.getLong("enquiry_number"), stamp.format(instant(rs, "created_at")),
                            rs.getObject("event_date", LocalDate.class).toString(), label(rs.getString("event_type")), rs.getInt("guest_count"),
                            label(rs.getString("status")), rs.getBigDecimal("quoted_amount") == null ? "" : money(rs.getBigDecimal("quoted_amount")),
                            money(rs.getBigDecimal("advance_paid_amount")));
                });
                yield c;
            }
            case PAYMENTS -> {
                Csv c = new Csv("Received", "For", "Reference", "Method", "Status", "Amount (INR)", "Refunded (INR)");
                jdbc.query("""
                        SELECT at, kind, reference, method, status, amount, refunded FROM (
                            SELECT p.captured_at AS at, p.purpose AS kind,
                                   coalesce((SELECT o.order_number FROM orders o WHERE o.id = p.order_id),
                                            (SELECT h.enquiry_number FROM party_hall_bookings h WHERE h.id = p.party_hall_booking_id)) AS reference,
                                   p.method, p.status, p.amount, p.amount_refunded AS refunded
                              FROM payments p WHERE p.status IN %s AND p.captured_at >= :start AND p.captured_at < :end
                            UNION ALL
                            SELECT bp.received_at, 'PARTY_HALL_' || bp.kind, h.enquiry_number, bp.method, bp.status, bp.amount, bp.refunded_amount
                              FROM booking_payments bp JOIN party_hall_bookings h ON h.id = bp.party_hall_booking_id
                             WHERE bp.payment_id IS NULL AND bp.status = 'RECEIVED' AND bp.received_at >= :start AND bp.received_at < :end
                        ) x ORDER BY at, reference LIMIT :limit""".formatted(RECEIVED), q, rs -> {
                    c.row(stamp.format(instant(rs, "at")), label(rs.getString("kind")), "#" + rs.getLong("reference"), label(rs.getString("method")),
                            label(rs.getString("status")), money(rs.getBigDecimal("amount")), money(rs.getBigDecimal("refunded")));
                });
                yield c;
            }
        };
        audit.record(AuditService.AuditEvent.of(AuditActions.REPORT_EXPORTED, ActorType.STAFF, staff.userId(), "report", null,
                Map.of("report", export.name(), "from", p.period().from().toString(), "to", p.period().to().toString(), "rows", csv.rows())));
        return csv.toString();
    }

    // ------------------------------------------------------------------ helpers

    private static Breakdown breakdown(ResultSet rs, int n) throws SQLException {
        return new Breakdown(rs.getString("k"), rs.getLong("n"), money(rs.getBigDecimal("a")));
    }

    private static long count(List<StatusCount> list, String status) {
        return list.stream().filter(s -> s.status().equals(status)).mapToLong(StatusCount::count).sum();
    }

    static String average(BigDecimal total, long count) {
        return count == 0 ? null : total.divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP).toPlainString();
    }

    static BigDecimal amount(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    static long number(Object value) {
        return value == null ? 0 : ((Number) value).longValue();
    }

    static String money(BigDecimal value) {
        return amount(value).setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime t = rs.getObject(column, OffsetDateTime.class);
        return t == null ? null : t.toInstant();
    }

    /** "PAY_AT_PICKUP" → "Pay at pickup" for exports. */
    static String label(String code) {
        if (code == null || code.isEmpty()) return "";
        String text = code.replace('_', ' ').toLowerCase(Locale.ROOT);
        return Character.toUpperCase(text.charAt(0)) + text.substring(1);
    }
}
