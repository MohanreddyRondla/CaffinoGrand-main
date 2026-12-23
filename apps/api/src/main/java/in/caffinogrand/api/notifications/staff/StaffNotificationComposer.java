package in.caffinogrand.api.notifications.staff;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditRecorded;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Turns an audited business event into the notification staff see, or into nothing when the event is
 * not worth a notification.
 *
 * <p>The text is built from the stored record (looked up by its id), never from anything a browser
 * sent, and never contains a customer's name, phone number, address or any payment credential:
 * only the order, booking or enquiry number, what happened, and amounts staff with that topic may
 * already see on the screen behind it.
 */
@Component
public class StaffNotificationComposer {

    /**
     * @param dedupeKey one notification per recipient for this key, whatever happens (retries, replays)
     * @param link      admin screen to open; null when there is nothing to open
     */
    public record Draft(StaffNotificationTopic topic, String type, String title, String body, String link,
                        String relatedType, UUID relatedId, String dedupeKey) {
    }

    private static final String ORDERS = "/admin/orders";
    private static final String BOOKINGS = "/admin/bookings";
    private static final String HALL = "/admin/party-hall";
    private static final String PAYMENTS = "/admin/payments";
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("d MMM, h:mm a", Locale.ENGLISH);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMM uuuu", Locale.ENGLISH);
    private static final Map<String, String> PICKUP = Map.of("SELF_PICKUP", "Self pickup", "DRIVE_IN", "Drive-in pickup", "DELIVERY", "Delivery");
    private static final Map<String, String> COUNTER_METHOD = Map.of("CASH", "cash", "UPI_AT_COUNTER", "UPI at the counter");
    private static final Map<String, String> HALL_METHOD = Map.of("CASH", "cash", "UPI_MANUAL", "UPI", "BANK_TRANSFER", "bank transfer",
            "CARD_AT_COUNTER", "card at the counter");
    private static final Map<String, String> EVENT = Map.of("BIRTHDAY", "Birthday", "ANNIVERSARY", "Anniversary", "CORPORATE", "Corporate event",
            "FAMILY_FUNCTION", "Family function", "OTHER", "Event");

    private final NamedParameterJdbcTemplate jdbc;
    private final RestaurantSettingsRepository settings;
    private final Clock clock;

    public StaffNotificationComposer(NamedParameterJdbcTemplate jdbc, RestaurantSettingsRepository settings, Clock clock) {
        this.jdbc = jdbc;
        this.settings = settings;
        this.clock = clock;
    }

    public Optional<Draft> compose(AuditRecorded recorded) {
        AuditEvent e = recorded.event();
        UUID id = e.entityId();
        String action = e.action();
        return Optional.ofNullable(switch (action) {
            // ---------------------------------------------------------------- orders
            case AuditActions.ORDER_PLACED -> order(id).map(o -> draft(StaffNotificationTopic.ORDERS, action, "New order #" + o.get("order_number"),
                    join(PICKUP.get(str(o, "fulfilment_type")), items(o), inr(o.get("total_amount")),
                            "ONLINE".equals(o.get("payment_method")) ? "Paid online" : "Pay at pickup"),
                    ORDERS, "order", id)).orElse(null);
            case AuditActions.ORDER_ACCEPTED -> order(id).map(o -> draft(StaffNotificationTopic.ORDERS, action,
                    "Order #" + o.get("order_number") + " accepted", "The kitchen has accepted the order.", ORDERS, "order", id)).orElse(null);
            case AuditActions.ORDER_READY -> order(id).map(o -> draft(StaffNotificationTopic.ORDERS, action,
                    "Order #" + o.get("order_number") + " is ready", join(PICKUP.get(str(o, "fulfilment_type")), "Ready to hand over"),
                    ORDERS, "order", id)).orElse(null);
            case AuditActions.ORDER_HANDED_OVER -> order(id).map(o -> draft(StaffNotificationTopic.ORDERS, action,
                    "Order #" + o.get("order_number") + " handed over", "Pickup complete.", ORDERS, "order", id)).orElse(null);
            case AuditActions.ORDER_CANCELLED -> order(id).map(o -> draft(StaffNotificationTopic.ORDERS, action,
                    "Order #" + o.get("order_number") + " cancelled", "Cancelled by the customer.", ORDERS, "order", id)).orElse(null);
            case AuditActions.ORDER_CUSTOMER_ARRIVED -> order(id).map(o -> draft(StaffNotificationTopic.ORDERS, action,
                    "Customer arrived for order #" + o.get("order_number"),
                    "DRIVE_IN".equals(o.get("fulfilment_type")) ? "Drive-in pickup: bring the order to the car." : "The customer is at the counter.",
                    ORDERS, "order", id)).orElse(null);

            // ---------------------------------------------------------------- payments
            case AuditActions.PAYMENT_COUNTER_COLLECTED -> order(id).map(o -> draft(StaffNotificationTopic.PAYMENTS, action,
                    "Payment received for order #" + o.get("order_number"),
                    inr(detail(e, "amount")) + " collected at the counter (" + COUNTER_METHOD.getOrDefault(String.valueOf(detail(e, "method")), "counter") + ").",
                    PAYMENTS, "order", id)).orElse(null);
            case AuditActions.PAYMENT_CAPTURED -> payment(id).map(p -> isHall(p)
                    ? draft(StaffNotificationTopic.PARTY_HALL, action,
                    ("PARTY_HALL_BALANCE".equals(p.get("purpose")) ? "Balance payment" : "Advance") + " received for enquiry #" + p.get("enquiry_number"),
                    inr(p.get("amount")) + " paid online.", HALL, "payment", id)
                    : draft(StaffNotificationTopic.PAYMENTS, action, "Payment received for order #" + p.get("order_number"),
                    inr(p.get("amount")) + " paid online.", PAYMENTS, "payment", id)).orElse(null);
            case AuditActions.PAYMENT_FAILED -> payment(id).map(p -> draft(isHall(p) ? StaffNotificationTopic.PARTY_HALL : StaffNotificationTopic.PAYMENTS, action,
                    "Payment failed for " + reference(p), "An online payment of " + inr(p.get("amount")) + " did not go through. The customer can try again.",
                    isHall(p) ? HALL : PAYMENTS, "payment", id)).orElse(null);
            case AuditActions.PAYMENT_REFUND_PROCESSED -> refund(id).map(r -> draft(StaffNotificationTopic.PAYMENTS, action,
                    "Refund completed for " + reference(r), inr(r.get("refund_amount")) + " was refunded.", PAYMENTS, "refund", id)).orElse(null);
            case AuditActions.PAYMENT_REFUND_FAILED -> refund(id).map(r -> draft(StaffNotificationTopic.PAYMENTS, action,
                    "Refund failed for " + reference(r),
                    "A refund of " + inr(r.get("refund_amount")) + " could not be completed. It needs attention on the Payments screen.",
                    PAYMENTS, "refund", id)).orElse(null);
            case AuditActions.PAYMENT_AMOUNT_MISMATCH -> payment(id).map(p -> draft(StaffNotificationTopic.PAYMENTS, action,
                    "Payment needs attention: " + reference(p), "The amount reported by the payment provider did not match. The payment was not accepted.",
                    PAYMENTS, "payment", id)).orElse(null);
            case AuditActions.PAYMENT_RECEIVED_ON_CLOSED, AuditActions.PAYMENT_STALE_CHECKOUT -> payment(id).map(p -> draft(StaffNotificationTopic.PAYMENTS, action,
                    "Payment needs attention: " + reference(p),
                    inr(p.get("amount")) + " was received after the amount due changed or the enquiry was closed. Check it on the Payments screen.",
                    PAYMENTS, "payment", id)).orElse(null);

            // ---------------------------------------------------------------- table bookings
            case AuditActions.TABLE_BOOKING_CREATED -> booking(id).map(b -> draft(StaffNotificationTopic.TABLE_BOOKINGS, action,
                    "PENDING_APPROVAL".equals(b.get("status")) ? "Booking #" + b.get("booking_number") + " is awaiting approval"
                            : "New table booking #" + b.get("booking_number"),
                    bookingLine(b), BOOKINGS, "table_booking", id)).orElse(null);
            case AuditActions.TABLE_BOOKING_APPROVED -> booking(id).map(b -> draft(StaffNotificationTopic.TABLE_BOOKINGS, action,
                    "Booking #" + b.get("booking_number") + " confirmed", bookingLine(b), BOOKINGS, "table_booking", id)).orElse(null);
            case AuditActions.TABLE_BOOKING_CANCELLED -> booking(id).map(b -> draft(StaffNotificationTopic.TABLE_BOOKINGS, action,
                    "Booking #" + b.get("booking_number") + " cancelled", bookingLine(b), BOOKINGS, "table_booking", id)).orElse(null);

            // ---------------------------------------------------------------- party hall
            case AuditActions.HALL_ENQUIRY_CREATED -> hall(id).map(h -> draft(StaffNotificationTopic.PARTY_HALL, action,
                    "New party hall enquiry #" + h.get("enquiry_number"), hallLine(h), HALL, "party_hall_booking", id)).orElse(null);
            case AuditActions.HALL_HELD -> hall(id).map(h -> draft(StaffNotificationTopic.PARTY_HALL, action,
                    "Quotation accepted for enquiry #" + h.get("enquiry_number"), "The date is held while the advance is awaited. " + hallLine(h),
                    HALL, "party_hall_booking", id)).orElse(null);
            // Several payments can be recorded on one enquiry, so this one is keyed by the audit entry itself.
            case AuditActions.HALL_PAYMENT_RECORDED -> hall(id).map(h -> new Draft(StaffNotificationTopic.PARTY_HALL, action,
                    "Payment received for enquiry #" + h.get("enquiry_number"),
                    inr(detail(e, "amount")) + " recorded (" + HALL_METHOD.getOrDefault(String.valueOf(detail(e, "method")), "manual") + ").",
                    HALL, "party_hall_booking", id, action + ":" + recorded.auditLogId())).orElse(null);
            case AuditActions.HALL_CONFIRMED -> hall(id).map(h -> draft(StaffNotificationTopic.PARTY_HALL, action,
                    "Enquiry #" + h.get("enquiry_number") + " confirmed", "The advance has been received. " + hallLine(h), HALL, "party_hall_booking", id)).orElse(null);
            case AuditActions.HALL_HOLD_EXPIRED -> hall(id).map(h -> new Draft(StaffNotificationTopic.PARTY_HALL, action,
                    "Enquiry #" + h.get("enquiry_number") + " needs attention", "The date hold expired without an advance. The date is free again.",
                    HALL, "party_hall_booking", id, action + ":" + recorded.auditLogId())).orElse(null);
            case AuditActions.HALL_ENQUIRY_WITHDRAWN -> hall(id).map(h -> draft(StaffNotificationTopic.PARTY_HALL, action,
                    "Enquiry #" + h.get("enquiry_number") + " withdrawn", "The customer withdrew the enquiry.", HALL, "party_hall_booking", id)).orElse(null);

            // ---------------------------------------------------------------- system (Owner)
            case AuditActions.PAYMENT_RECONCILED -> {
                long issues = detail(e, "issues") instanceof Number n ? n.longValue() : 0;
                yield issues <= 0 ? null : draft(StaffNotificationTopic.SYSTEM, action,
                        "Payment reconciliation found " + issues + (issues == 1 ? " issue" : " issues"),
                        "The check against the payment provider reported differences. Review them on the Payments screen.",
                        PAYMENTS, "payment_reconciliation_report", id);
            }
            // At most one per hour: a burst of forged webhooks must not flood the Owner.
            case AuditActions.PAYMENT_WEBHOOK_REJECTED -> new Draft(StaffNotificationTopic.SYSTEM, action,
                    "A payment provider message was rejected",
                    "A message claiming to come from the payment provider failed its signature check. No payment was changed.",
                    PAYMENTS, null, null, action + ":" + clock.instant().truncatedTo(ChronoUnit.HOURS));
            default -> null;
        });
    }

    // ------------------------------------------------------------------ helpers

    private static Draft draft(StaffNotificationTopic topic, String type, String title, String body, String link, String relatedType, UUID relatedId) {
        return new Draft(topic, type, title, body, link, relatedType, relatedId, type + ":" + relatedId);
    }

    private static Object detail(AuditEvent e, String key) {
        return e.after() == null ? null : e.after().get(key);
    }

    private Optional<Map<String, Object>> order(UUID id) {
        return one("""
                SELECT o.order_number, o.fulfilment_type, o.total_amount, o.payment_method,
                       (SELECT coalesce(sum(quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items
                  FROM orders o WHERE o.id = :id""", id);
    }

    private Optional<Map<String, Object>> payment(UUID id) {
        return one("""
                SELECT p.purpose, p.amount, p.method,
                       (SELECT o.order_number FROM orders o WHERE o.id = p.order_id) AS order_number,
                       (SELECT h.enquiry_number FROM party_hall_bookings h WHERE h.id = p.party_hall_booking_id) AS enquiry_number
                  FROM payments p WHERE p.id = :id""", id);
    }

    private Optional<Map<String, Object>> refund(UUID id) {
        return one("""
                SELECT r.amount AS refund_amount, p.purpose,
                       (SELECT o.order_number FROM orders o WHERE o.id = p.order_id) AS order_number,
                       (SELECT h.enquiry_number FROM party_hall_bookings h WHERE h.id = p.party_hall_booking_id) AS enquiry_number
                  FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE r.id = :id""", id);
    }

    private Optional<Map<String, Object>> booking(UUID id) {
        return one("SELECT booking_number, starts_at, party_size, status FROM table_bookings WHERE id = :id", id);
    }

    private Optional<Map<String, Object>> hall(UUID id) {
        return one("SELECT enquiry_number, event_type, event_date, guest_count FROM party_hall_bookings WHERE id = :id", id);
    }

    private Optional<Map<String, Object>> one(String sql, UUID id) {
        if (id == null) return Optional.empty();
        List<Map<String, Object>> rows = jdbc.queryForList(sql, Map.of("id", id));
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.getFirst());
    }

    private static boolean isHall(Map<String, Object> payment) {
        return !"ORDER".equals(payment.get("purpose"));
    }

    private static String reference(Map<String, Object> row) {
        return row.get("order_number") != null ? "order #" + row.get("order_number") : "enquiry #" + row.get("enquiry_number");
    }

    private static String items(Map<String, Object> order) {
        long n = ((Number) order.get("items")).longValue();
        return n + (n == 1 ? " item" : " items");
    }

    private String bookingLine(Map<String, Object> b) {
        int guests = ((Number) b.get("party_size")).intValue();
        return join(when(b.get("starts_at")), guests + (guests == 1 ? " guest" : " guests"));
    }

    private static String hallLine(Map<String, Object> h) {
        Object date = h.get("event_date");
        LocalDate day = date instanceof java.sql.Date d ? d.toLocalDate() : (LocalDate) date;
        return join(EVENT.getOrDefault(String.valueOf(h.get("event_type")), "Event"), DAY.format(day), h.get("guest_count") + " guests");
    }

    /** A stored instant as restaurant-local text, e.g. "5 Oct, 7:30 PM". */
    private String when(Object timestamp) {
        ZoneId zone = ZoneId.of(settings.findSingleton().orElseThrow().getTimezone());
        java.time.Instant instant = timestamp instanceof java.sql.Timestamp t ? t.toInstant() : ((OffsetDateTime) timestamp).toInstant();
        return WHEN.format(instant.atZone(zone));
    }

    private static String str(Map<String, Object> row, String key) {
        return row.get(key) == null ? null : row.get(key).toString();
    }

    /** "₹540" for whole rupees, "₹249.50" otherwise. */
    static String inr(Object amount) {
        if (amount == null) return "An amount";
        BigDecimal value = amount instanceof BigDecimal b ? b : new BigDecimal(amount.toString());
        boolean whole = value.stripTrailingZeros().scale() <= 0;
        String plain = value.setScale(whole ? 0 : 2, java.math.RoundingMode.HALF_UP).toPlainString();
        int dot = plain.indexOf('.');
        String rupees = dot < 0 ? plain : plain.substring(0, dot);
        // Indian grouping: the last three digits, then pairs (1,25,000), as everywhere else in the admin.
        StringBuilder grouped = new StringBuilder(rupees.length() > 3 ? rupees.substring(rupees.length() - 3) : rupees);
        for (int end = rupees.length() - 3; end > 0; end -= 2) {
            grouped.insert(0, rupees.substring(Math.max(0, end - 2), end) + ",");
        }
        return "₹" + grouped + (dot < 0 ? "" : plain.substring(dot));
    }

    private static String join(String... parts) {
        return String.join(" · ", java.util.Arrays.stream(parts).filter(p -> p != null && !p.isBlank()).toList());
    }
}
