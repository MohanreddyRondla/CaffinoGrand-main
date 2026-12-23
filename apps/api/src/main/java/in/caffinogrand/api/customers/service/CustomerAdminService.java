package in.caffinogrand.api.customers.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.util.Csv;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.Address;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.CustomerDetail;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.CustomerPage;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.CustomerRow;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.HallEnquiryRow;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.HistoryPage;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.OrderRow;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.PaymentRow;
import in.caffinogrand.api.customers.web.AdminCustomerDtos.TableBookingRow;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Customer directory for staff (Phase 10). Read-only by design: the domain has no rule for
 * suspending, deleting or editing a customer, so nothing here changes one.
 *
 * <p>Lists are searched, filtered, sorted and paged in the database, so the browser never receives the
 * whole customer table. The figures per customer are counted from the order, booking and payment
 * tables (indexed by customer), never stored twice.
 *
 * <p><b>Total spent</b> = money actually received on the customer's food orders (payments in a
 * captured state) minus what was refunded. Unpaid, failed and pending payments count as nothing.
 */
@Service
@Transactional(readOnly = true)
public class CustomerAdminService {

    public enum Sort { REGISTERED, NAME, ORDERS, SPENT, LAST_ACTIVITY }

    public enum Filter { ALL, ORDERED, BOOKED, NO_ACTIVITY }

    static final int MAX_PAGE_SIZE = 100;
    static final int HISTORY_PAGE_SIZE = 10;
    /** Export ceiling, so one request can never stream an unbounded file. */
    static final int EXPORT_LIMIT = 50_000;

    /** One row per customer with the counted figures. Deleted accounts are never listed. */
    private static final String CUSTOMERS = """
            WITH base AS (
                SELECT c.id, c.full_name, c.email, c.vehicle_number, c.vehicle_description, c.created_at AS registered_at,
                       u.phone_e164, u.phone_verified_at, u.status, u.last_login_at
                  FROM customers c JOIN users u ON u.id = c.user_id
                 WHERE u.deleted_at IS NULL AND u.user_type = 'CUSTOMER'
                   AND (:matchAll = true
                        OR (:byName = true AND lower(coalesce(c.full_name, '')) LIKE :namePattern ESCAPE '\\')
                        OR (:byPhone = true AND u.phone_e164 LIKE :phonePattern ESCAPE '\\'))
            ), counted AS (
                SELECT b.*,
                       (SELECT count(*) FROM orders o WHERE o.customer_id = b.id AND o.placed_at IS NOT NULL) AS orders,
                       (SELECT max(coalesce(o.placed_at, o.created_at)) FROM orders o WHERE o.customer_id = b.id) AS last_order_at,
                       (SELECT count(*) FROM table_bookings t WHERE t.customer_id = b.id) AS table_bookings,
                       (SELECT max(t.created_at) FROM table_bookings t WHERE t.customer_id = b.id) AS last_booking_at,
                       (SELECT count(*) FROM party_hall_bookings h WHERE h.customer_id = b.id) AS hall_enquiries,
                       (SELECT max(h.created_at) FROM party_hall_bookings h WHERE h.customer_id = b.id) AS last_enquiry_at,
                       (SELECT coalesce(sum(p.amount - p.amount_refunded), 0)
                          FROM payments p JOIN orders o ON o.id = p.order_id
                         WHERE o.customer_id = b.id AND p.status IN ('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED')) AS total_spent
                  FROM base b
            ), listed AS (
                SELECT k.*, greatest(k.last_order_at, k.last_booking_at, k.last_enquiry_at, k.last_login_at) AS last_activity_at
                  FROM counted k
            )
            """;

    private static final Map<Filter, String> FILTERS = Map.of(
            Filter.ALL, "true",
            Filter.ORDERED, "orders > 0",
            Filter.BOOKED, "(table_bookings > 0 OR hall_enquiries > 0)",
            Filter.NO_ACTIVITY, "(orders = 0 AND table_bookings = 0 AND hall_enquiries = 0)");

    private static final Map<Sort, String> SORTS = Map.of(
            Sort.REGISTERED, "registered_at DESC, id",
            Sort.NAME, "lower(coalesce(full_name, '')) = '' , lower(coalesce(full_name, '')), registered_at DESC, id",
            Sort.ORDERS, "orders DESC, registered_at DESC, id",
            Sort.SPENT, "total_spent DESC, registered_at DESC, id",
            Sort.LAST_ACTIVITY, "last_activity_at DESC NULLS LAST, registered_at DESC, id");

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditService audit;
    private final RestaurantSettingsRepository settings;

    public CustomerAdminService(NamedParameterJdbcTemplate jdbc, AuditService audit, RestaurantSettingsRepository settings) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.settings = settings;
    }

    // ------------------------------------------------------------------ directory

    public CustomerPage list(String query, Filter filter, Sort sort, int page, int size) {
        int pageSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        int pageIndex = Math.max(page, 0);
        MapSqlParameterSource params = search(query);
        String where = FILTERS.get(filter == null ? Filter.ALL : filter);
        Long total = jdbc.queryForObject(CUSTOMERS + "SELECT count(*) FROM listed WHERE " + where, params, Long.class);
        long count = total == null ? 0 : total;
        params.addValue("limit", pageSize).addValue("offset", (long) pageIndex * pageSize);
        List<CustomerRow> rows = jdbc.query(CUSTOMERS + "SELECT * FROM listed WHERE " + where
                + " ORDER BY " + SORTS.get(sort == null ? Sort.REGISTERED : sort) + " LIMIT :limit OFFSET :offset", params, ROW);
        return new CustomerPage(rows, pageIndex, pageSize, (int) Math.ceil(count / (double) pageSize), count);
    }

    public CustomerDetail detail(UUID id) {
        MapSqlParameterSource params = search(null).addValue("id", id);
        List<CustomerDetail> found = jdbc.query(CUSTOMERS + "SELECT * FROM listed WHERE id = :id", params, (rs, n) -> new CustomerDetail(
                rs.getObject("id", UUID.class), rs.getString("full_name"), rs.getString("phone_e164"), instant(rs, "phone_verified_at"),
                rs.getString("email"), rs.getString("status"), instant(rs, "registered_at"), instant(rs, "last_login_at"),
                rs.getString("vehicle_number"), rs.getString("vehicle_description"), rs.getLong("orders"), rs.getLong("table_bookings"),
                rs.getLong("hall_enquiries"), instant(rs, "last_activity_at"), money(rs.getBigDecimal("total_spent")), List.of()));
        if (found.isEmpty()) throw ApiException.notFound("Customer");
        CustomerDetail d = found.getFirst();
        List<Address> addresses = jdbc.query("""
                SELECT label, line1, line2, landmark, city, state, postal_code, is_default
                  FROM customer_addresses WHERE customer_id = :id ORDER BY is_default DESC, created_at""",
                Map.of("id", id), (rs, n) -> new Address(rs.getString("label"), rs.getString("line1"), rs.getString("line2"),
                        rs.getString("landmark"), rs.getString("city"), rs.getString("state"), rs.getString("postal_code"),
                        rs.getBoolean("is_default")));
        return new CustomerDetail(d.id(), d.name(), d.phone(), d.phoneVerifiedAt(), d.email(), d.status(), d.registeredAt(),
                d.lastSignInAt(), d.vehicleNumber(), d.vehicleDescription(), d.orders(), d.tableBookings(), d.hallEnquiries(),
                d.lastActivityAt(), d.totalSpent(), addresses);
    }

    // ------------------------------------------------------------------ history (paged, newest first)

    public HistoryPage<OrderRow> orders(UUID customerId, int page) {
        requireCustomer(customerId);
        return history(customerId, page,
                "SELECT count(*) FROM orders WHERE customer_id = :id AND placed_at IS NOT NULL",
                """
                SELECT order_number, coalesce(placed_at, created_at) AS placed, status, fulfilment_type, total_amount, payment_status, payment_method
                  FROM orders WHERE customer_id = :id AND placed_at IS NOT NULL
                 ORDER BY coalesce(placed_at, created_at) DESC, order_number DESC""",
                (rs, n) -> new OrderRow(rs.getLong("order_number"), instant(rs, "placed"), rs.getString("status"),
                        rs.getString("fulfilment_type"), money(rs.getBigDecimal("total_amount")), rs.getString("payment_status"),
                        rs.getString("payment_method")));
    }

    public HistoryPage<TableBookingRow> tableBookings(UUID customerId, int page) {
        requireCustomer(customerId);
        return history(customerId, page,
                "SELECT count(*) FROM table_bookings WHERE customer_id = :id",
                """
                SELECT booking_number, starts_at, party_size, status, source
                  FROM table_bookings WHERE customer_id = :id ORDER BY starts_at DESC, booking_number DESC""",
                (rs, n) -> new TableBookingRow(rs.getLong("booking_number"), instant(rs, "starts_at"), rs.getInt("party_size"),
                        rs.getString("status"), rs.getString("source")));
    }

    public HistoryPage<HallEnquiryRow> hallEnquiries(UUID customerId, int page) {
        requireCustomer(customerId);
        return history(customerId, page,
                "SELECT count(*) FROM party_hall_bookings WHERE customer_id = :id",
                """
                SELECT enquiry_number, event_date, event_type, guest_count, status, quoted_amount, advance_paid_amount, created_at
                  FROM party_hall_bookings WHERE customer_id = :id ORDER BY created_at DESC, enquiry_number DESC""",
                (rs, n) -> new HallEnquiryRow(rs.getLong("enquiry_number"), rs.getObject("event_date", LocalDate.class),
                        rs.getString("event_type"), rs.getInt("guest_count"), rs.getString("status"),
                        money(rs.getBigDecimal("quoted_amount")), money(rs.getBigDecimal("advance_paid_amount")), instant(rs, "created_at")));
    }

    /**
     * Payments on the customer's orders and on their own party hall enquiries. Only what staff need:
     * amount, method, state and time. Provider ids, signatures and payloads are never selected.
     */
    public HistoryPage<PaymentRow> payments(UUID customerId, int page) {
        requireCustomer(customerId);
        String union = """
                (SELECT 'ORDER' AS kind, o.order_number AS reference, p.purpose, p.method, p.status, p.amount,
                        p.amount_refunded AS refunded, coalesce(p.captured_at, p.created_at) AS at
                   FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.customer_id = :id
                 UNION ALL
                 SELECT 'PARTY_HALL', h.enquiry_number, bp.kind, bp.method, bp.status, bp.amount, bp.refunded_amount,
                        coalesce(bp.received_at, bp.created_at)
                   FROM booking_payments bp JOIN party_hall_bookings h ON h.id = bp.party_hall_booking_id
                  WHERE h.customer_id = :id) x""";
        return history(customerId, page, "SELECT count(*) FROM " + union, "SELECT * FROM " + union + " ORDER BY at DESC, reference DESC",
                (rs, n) -> new PaymentRow(rs.getString("kind"), rs.getLong("reference"), rs.getString("purpose"), rs.getString("method"),
                        rs.getString("status"), money(rs.getBigDecimal("amount")), money(rs.getBigDecimal("refunded")), instant(rs, "at")));
    }

    // ------------------------------------------------------------------ export

    /**
     * The whole directory as CSV (Owner only: customers.export). Built on the server from the same
     * query as the list; every cell is neutralised against spreadsheet formulas. The export is audited
     * with the number of rows, never with customer data.
     */
    @Transactional
    public String exportCsv(AuthPrincipal staff) {
        ZoneId zone = ZoneId.of(settings.findSingleton().orElseThrow().getTimezone());
        MapSqlParameterSource params = search(null).addValue("limit", EXPORT_LIMIT);
        List<CustomerRow> rows = jdbc.query(CUSTOMERS + "SELECT * FROM listed ORDER BY registered_at DESC, id LIMIT :limit", params, ROW);
        DateTimeFormatter date = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(zone);
        Csv csv = new Csv("Name", "Mobile", "Registered", "Orders", "Table bookings", "Party hall enquiries", "Last activity", "Total spent (INR)");
        for (CustomerRow r : rows) {
            csv.row(r.name(), r.phone(), date.format(r.registeredAt()), r.orders(), r.tableBookings(), r.hallEnquiries(),
                    r.lastActivityAt() == null ? "" : date.format(r.lastActivityAt()), r.totalSpent());
        }
        audit.record(AuditService.AuditEvent.of(AuditActions.CUSTOMERS_EXPORTED, ActorType.STAFF, staff.userId(), "customer", null,
                Map.of("rows", rows.size(), "format", "csv")));
        return csv.toString();
    }

    // ------------------------------------------------------------------ helpers

    private static final RowMapper<CustomerRow> ROW = (rs, n) -> new CustomerRow(
            rs.getObject("id", UUID.class), rs.getString("full_name"), rs.getString("phone_e164"), instant(rs, "registered_at"),
            rs.getLong("orders"), rs.getLong("table_bookings"), rs.getLong("hall_enquiries"), instant(rs, "last_activity_at"),
            money(rs.getBigDecimal("total_spent")));

    private void requireCustomer(UUID id) {
        Long n = jdbc.queryForObject("""
                SELECT count(*) FROM customers c JOIN users u ON u.id = c.user_id
                 WHERE c.id = :id AND u.deleted_at IS NULL""", Map.of("id", id), Long.class);
        if (n == null || n == 0) throw ApiException.notFound("Customer");
    }

    private <T> HistoryPage<T> history(UUID customerId, int page, String countSql, String listSql, RowMapper<T> mapper) {
        int pageIndex = Math.max(page, 0);
        MapSqlParameterSource params = new MapSqlParameterSource("id", customerId)
                .addValue("limit", HISTORY_PAGE_SIZE).addValue("offset", (long) pageIndex * HISTORY_PAGE_SIZE);
        Long total = jdbc.queryForObject(countSql, params, Long.class);
        long count = total == null ? 0 : total;
        List<T> rows = jdbc.query(listSql + " LIMIT :limit OFFSET :offset", params, mapper);
        return new HistoryPage<>(rows, pageIndex, HISTORY_PAGE_SIZE, (int) Math.ceil(count / (double) HISTORY_PAGE_SIZE), count);
    }

    /**
     * Search by name (any part, case-insensitive) or by mobile number (any run of at least three
     * digits). Wildcards typed by staff are matched literally.
     */
    static MapSqlParameterSource search(String query) {
        String q = query == null ? "" : query.trim();
        String digits = q.replaceAll("\\D", "");
        boolean phoneLike = !q.isEmpty() && q.matches("[\\d\\s+()-]+");
        String name = phoneLike ? "" : q.toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return new MapSqlParameterSource()
                .addValue("matchAll", q.isEmpty())
                .addValue("byName", !name.isEmpty())
                .addValue("namePattern", "%" + name + "%")
                .addValue("byPhone", digits.length() >= 3)
                .addValue("phonePattern", "%" + digits + "%");
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime t = rs.getObject(column, OffsetDateTime.class);
        return t == null ? null : t.toInstant();
    }

    private static String money(BigDecimal amount) {
        return amount == null ? null : amount.setScale(2, java.math.RoundingMode.UNNECESSARY).toPlainString();
    }
}
