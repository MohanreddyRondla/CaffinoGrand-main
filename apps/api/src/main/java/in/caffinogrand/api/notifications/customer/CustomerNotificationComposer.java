package in.caffinogrand.api.notifications.customer;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditRecorded;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Turns an audited business event into the notification its customer sees, or into nothing when the
 * event is not one a customer is told about (or the record has no customer account behind it).
 *
 * <p>The recipient and the text come from the stored record, looked up by its id: the order's, booking's
 * or enquiry's own customer. Nothing a browser sent decides who is notified. The text names the order,
 * booking or enquiry number, what happened and, where useful, an amount or a time; it never contains a
 * name, phone number, address or any payment detail.
 */
@Component
public class CustomerNotificationComposer {

    /**
     * @param userId    the customer's user id (the only recipient)
     * @param link      customer page to open
     * @param dedupeKey one notification for this customer and key, whatever happens (retries, replays)
     */
    public record Draft(UUID userId, CustomerNotificationKey key, String type, String title, String body, String link,
                        String relatedType, UUID relatedId, String dedupeKey) {
    }

    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("d MMMM 'at' h:mm a", Locale.ENGLISH);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMMM uuuu", Locale.ENGLISH);
    private static final String NOT_CONFIRMED = " An enquiry is not a confirmed booking until the restaurant confirms it.";

    private final NamedParameterJdbcTemplate jdbc;
    private final RestaurantSettingsRepository settings;

    public CustomerNotificationComposer(NamedParameterJdbcTemplate jdbc, RestaurantSettingsRepository settings) {
        this.jdbc = jdbc;
        this.settings = settings;
    }

    public Optional<Draft> compose(AuditRecorded recorded) {
        AuditEvent e = recorded.event();
        UUID id = e.entityId();
        String action = e.action();
        Optional<Draft> draft = switch (action) {
            // ---------------------------------------------------------------- orders
            case AuditActions.ORDER_PLACED -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_CONFIRMATION, action, id,
                    "Order #" + o.get("order_number") + " placed",
                    "Your order #" + o.get("order_number") + " has been placed successfully. We will let you know when the restaurant accepts it."));
            case AuditActions.ORDER_ACCEPTED -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_PREPARATION, action, id,
                    "Order #" + o.get("order_number") + " accepted", "Good news! The restaurant has accepted your order."));
            case AuditActions.ORDER_PREPARING -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_PREPARATION, action, id,
                    "Order #" + o.get("order_number") + " is being prepared", "Your food is being freshly prepared."));
            case AuditActions.ORDER_READY -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_READY, action, id,
                    "Order #" + o.get("order_number") + " is ready",
                    "DRIVE_IN".equals(o.get("fulfilment_type")) ? "Your order is ready. Let us know when you arrive and we will bring it to your car."
                            : "Your order is ready for pickup."));
            case AuditActions.ORDER_HANDED_OVER -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_READY, action, id,
                    "Order #" + o.get("order_number") + " handed over", "Thank you! Your order has been handed over. Enjoy your meal."));
            case AuditActions.ORDER_CANCELLED -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_CANCELLATION_REFUND, action, id,
                    "Order #" + o.get("order_number") + " cancelled", "Your order has been cancelled as you asked."));
            case AuditActions.ORDER_REJECTED -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_CANCELLATION_REFUND, action, id,
                    "Order #" + o.get("order_number") + " could not be accepted",
                    "Sorry, the restaurant could not accept your order. If you paid online, the amount will be refunded."));
            case AuditActions.ORDER_PAYMENT_EXPIRED -> order(id).map(o -> order(o, CustomerNotificationKey.ORDER_CANCELLATION_REFUND, action, id,
                    "Order #" + o.get("order_number") + " was not paid",
                    "The payment was not completed in time, so the order was closed. You have not been charged for it."));

            // ---------------------------------------------------------------- payments and refunds
            case AuditActions.PAYMENT_CAPTURED -> payment(id).map(p -> isHall(p)
                    ? hall(p, CustomerNotificationKey.HALL_CONFIRMATION, action, "payment", id,
                    "Payment received for enquiry #" + p.get("enquiry_number"), "We have received your payment of " + inr(p.get("amount")) + ".")
                    : order(p, CustomerNotificationKey.ORDER_CONFIRMATION, action, "payment", id,
                    "Payment received for order #" + p.get("order_number"), "Your payment of " + inr(p.get("amount")) + " was successful."));
            case AuditActions.PAYMENT_FAILED -> payment(id).map(p -> isHall(p)
                    ? hall(p, CustomerNotificationKey.HALL_CONFIRMATION, action, "payment", id,
                    "Payment failed for enquiry #" + p.get("enquiry_number"),
                    "Your payment of " + inr(p.get("amount")) + " did not go through. You can try again from the enquiry.")
                    : order(p, CustomerNotificationKey.ORDER_CONFIRMATION, action, "payment", id,
                    "Payment failed for order #" + p.get("order_number"),
                    "Your payment of " + inr(p.get("amount")) + " did not go through. You can try again from the order."));
            case AuditActions.PAYMENT_REFUND_REQUESTED -> refund(id).map(r -> refunded(r, action, id,
                    "Refund started for " + reference(r), "A refund of " + inr(r.get("refund_amount")) + " has been started. We will tell you when it is completed."));
            case AuditActions.PAYMENT_REFUND_PROCESSED -> refund(id).map(r -> refunded(r, action, id,
                    "Refund completed for " + reference(r),
                    inr(r.get("refund_amount")) + " has been refunded. It can take a few days to appear in your account, depending on your bank."));

            // ---------------------------------------------------------------- table bookings
            case AuditActions.TABLE_BOOKING_CREATED -> booking(id).map(b -> "PENDING_APPROVAL".equals(b.get("status"))
                    ? booking(b, CustomerNotificationKey.BOOKING_CONFIRMATION, action, id, "Booking request #" + b.get("booking_number") + " received",
                    "Your request for " + bookingLine(b) + " has been sent. The restaurant will confirm it; it is not confirmed yet.")
                    : booking(b, CustomerNotificationKey.BOOKING_CONFIRMATION, action, id, "Booking #" + b.get("booking_number") + " confirmed",
                    "Your table booking for " + bookingLine(b) + " is confirmed."));
            case AuditActions.TABLE_BOOKING_APPROVED -> booking(id).map(b -> booking(b, CustomerNotificationKey.BOOKING_CONFIRMATION, action, id,
                    "Booking #" + b.get("booking_number") + " confirmed", "Your table booking for " + bookingLine(b) + " is confirmed."));
            case AuditActions.TABLE_BOOKING_DECLINED -> booking(id).map(b -> booking(b, CustomerNotificationKey.BOOKING_CONFIRMATION, action, id,
                    "Booking #" + b.get("booking_number") + " could not be confirmed",
                    "Sorry, the restaurant could not confirm your request for " + bookingLine(b) + ". Please choose another time."));
            case AuditActions.TABLE_BOOKING_CANCELLED -> booking(id).map(b -> booking(b, CustomerNotificationKey.BOOKING_CHANGES, action, id,
                    "Booking #" + b.get("booking_number") + " cancelled", "Your table booking for " + bookingLine(b) + " has been cancelled."));

            // ---------------------------------------------------------------- party hall
            case AuditActions.HALL_ENQUIRY_CREATED -> hallRow(id).map(h -> hall(h, CustomerNotificationKey.HALL_ENQUIRY, action, "party_hall_booking", id,
                    "Enquiry #" + h.get("enquiry_number") + " received",
                    "We have received your party hall enquiry for " + hallLine(h) + ". The restaurant will reply to you." + NOT_CONFIRMED));
            case AuditActions.HALL_QUOTED -> hallRow(id).map(h -> hall(h, CustomerNotificationKey.HALL_QUOTATION, action, "party_hall_booking", id,
                    "Quotation ready for enquiry #" + h.get("enquiry_number"),
                    "The restaurant has shared a quotation" + (h.get("quoted_amount") == null ? "" : " of " + inr(h.get("quoted_amount")))
                            + " for " + hallLine(h) + ". Open the enquiry to see it." + NOT_CONFIRMED));
            case AuditActions.HALL_HELD -> hallRow(id).map(h -> hall(h, CustomerNotificationKey.HALL_QUOTATION, action, "party_hall_booking", id,
                    "Date held for enquiry #" + h.get("enquiry_number"),
                    "Your date is being held while the advance is awaited. The booking is confirmed once the advance is received."));
            case AuditActions.HALL_CONFIRMED -> hallRow(id).map(h -> hall(h, CustomerNotificationKey.HALL_CONFIRMATION, action, "party_hall_booking", id,
                    "Party hall booking confirmed (enquiry #" + h.get("enquiry_number") + ")",
                    "Your party hall booking for " + hallLine(h) + " is confirmed."));
            // Several payments can be recorded on one enquiry, so this one is keyed by the audit entry itself.
            case AuditActions.HALL_PAYMENT_RECORDED -> hallRow(id).map(h -> new Draft(userId(h), CustomerNotificationKey.HALL_CONFIRMATION, action,
                    "Payment recorded for enquiry #" + h.get("enquiry_number"),
                    "The restaurant has recorded your payment" + (detail(e, "amount") == null ? "" : " of " + inr(detail(e, "amount"))) + ".",
                    hallLink(h), "party_hall_booking", id, action + ":" + recorded.auditLogId()));
            case AuditActions.HALL_HOLD_EXPIRED -> hallRow(id).map(h -> new Draft(userId(h), CustomerNotificationKey.HALL_ENQUIRY, action,
                    "The date hold for enquiry #" + h.get("enquiry_number") + " has ended",
                    "The advance was not received in time, so the date is no longer held. Contact the restaurant if you still want it.",
                    hallLink(h), "party_hall_booking", id, action + ":" + recorded.auditLogId()));
            case AuditActions.HALL_LOST -> hallRow(id).map(h -> hall(h, CustomerNotificationKey.HALL_ENQUIRY, action, "party_hall_booking", id,
                    "Enquiry #" + h.get("enquiry_number") + " closed", "The restaurant has closed your enquiry for " + hallLine(h) + ". No booking was made."));
            case AuditActions.HALL_CANCELLED -> hallRow(id).map(h -> hall(h, CustomerNotificationKey.HALL_ENQUIRY, action, "party_hall_booking", id,
                    "Party hall booking cancelled (enquiry #" + h.get("enquiry_number") + ")",
                    "Your party hall booking for " + hallLine(h) + " has been cancelled."));
            case AuditActions.HALL_ENQUIRY_WITHDRAWN -> hallRow(id).map(h -> hall(h, CustomerNotificationKey.HALL_ENQUIRY, action, "party_hall_booking", id,
                    "Enquiry #" + h.get("enquiry_number") + " withdrawn", "Your party hall enquiry has been withdrawn as you asked."));
            default -> Optional.<Draft>empty();
        };
        return draft.filter(d -> d.userId() != null); // a record with no customer account behind it notifies nobody
    }

    // ------------------------------------------------------------------ drafts

    private static Draft order(Map<String, Object> row, CustomerNotificationKey key, String type, UUID id, String title, String body) {
        return order(row, key, type, "order", id, title, body);
    }

    private static Draft order(Map<String, Object> row, CustomerNotificationKey key, String type, String relatedType, UUID id, String title, String body) {
        return new Draft(userId(row), key, type, title, body, "/orders/" + row.get("order_number"), relatedType, id, type + ":" + id);
    }

    private static Draft booking(Map<String, Object> row, CustomerNotificationKey key, String type, UUID id, String title, String body) {
        return new Draft(userId(row), key, type, title, body, "/bookings/" + row.get("booking_number"), "table_booking", id, type + ":" + id);
    }

    private static Draft hall(Map<String, Object> row, CustomerNotificationKey key, String type, String relatedType, UUID id, String title, String body) {
        return new Draft(userId(row), key, type, title, body, hallLink(row), relatedType, id, type + ":" + id);
    }

    private static Draft refunded(Map<String, Object> refund, String type, UUID id, String title, String body) {
        return isHall(refund)
                ? hall(refund, CustomerNotificationKey.HALL_CONFIRMATION, type, "refund", id, title, body)
                : order(refund, CustomerNotificationKey.ORDER_CANCELLATION_REFUND, type, "refund", id, title, body);
    }

    private static String hallLink(Map<String, Object> row) {
        return "/party-hall/enquiries/" + row.get("enquiry_number");
    }

    // ------------------------------------------------------------------ lookups (each returns the record's own customer)

    private Optional<Map<String, Object>> order(UUID id) {
        return one("""
                SELECT o.order_number, o.fulfilment_type, c.user_id
                  FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
                 WHERE o.id = :id""", id);
    }

    private Optional<Map<String, Object>> payment(UUID id) {
        return one("""
                SELECT p.purpose, p.amount, o.order_number, h.enquiry_number, coalesce(co.user_id, ch.user_id) AS user_id
                  FROM payments p
                  LEFT JOIN orders o ON o.id = p.order_id
                  LEFT JOIN customers co ON co.id = o.customer_id
                  LEFT JOIN party_hall_bookings h ON h.id = p.party_hall_booking_id
                  LEFT JOIN customers ch ON ch.id = h.customer_id
                 WHERE p.id = :id""", id);
    }

    private Optional<Map<String, Object>> refund(UUID id) {
        return one("""
                SELECT r.amount AS refund_amount, p.purpose, o.order_number, h.enquiry_number, coalesce(co.user_id, ch.user_id) AS user_id
                  FROM refunds r
                  JOIN payments p ON p.id = r.payment_id
                  LEFT JOIN orders o ON o.id = p.order_id
                  LEFT JOIN customers co ON co.id = o.customer_id
                  LEFT JOIN party_hall_bookings h ON h.id = p.party_hall_booking_id
                  LEFT JOIN customers ch ON ch.id = h.customer_id
                 WHERE r.id = :id""", id);
    }

    private Optional<Map<String, Object>> booking(UUID id) {
        return one("""
                SELECT b.booking_number, b.starts_at, b.party_size, b.status, c.user_id
                  FROM table_bookings b LEFT JOIN customers c ON c.id = b.customer_id
                 WHERE b.id = :id""", id);
    }

    private Optional<Map<String, Object>> hallRow(UUID id) {
        return one("""
                SELECT h.enquiry_number, h.event_date, h.guest_count, h.quoted_amount, c.user_id
                  FROM party_hall_bookings h LEFT JOIN customers c ON c.id = h.customer_id
                 WHERE h.id = :id""", id);
    }

    private Optional<Map<String, Object>> one(String sql, UUID id) {
        if (id == null) return Optional.empty();
        List<Map<String, Object>> rows = jdbc.queryForList(sql, Map.of("id", id));
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.getFirst());
    }

    // ------------------------------------------------------------------ helpers

    private static UUID userId(Map<String, Object> row) {
        return (UUID) row.get("user_id");
    }

    private static Object detail(AuditEvent e, String key) {
        return e.after() == null ? null : e.after().get(key);
    }

    private static boolean isHall(Map<String, Object> payment) {
        return !"ORDER".equals(payment.get("purpose"));
    }

    private static String reference(Map<String, Object> row) {
        return row.get("order_number") != null ? "order #" + row.get("order_number") : "enquiry #" + row.get("enquiry_number");
    }

    /** "4 guests on 20 November at 7:00 PM", in the restaurant's time zone (where the table is). */
    private String bookingLine(Map<String, Object> b) {
        int guests = ((Number) b.get("party_size")).intValue();
        ZoneId zone = ZoneId.of(settings.findSingleton().orElseThrow().getTimezone());
        Object t = b.get("starts_at");
        java.time.Instant instant = t instanceof java.sql.Timestamp ts ? ts.toInstant() : ((OffsetDateTime) t).toInstant();
        return guests + (guests == 1 ? " guest" : " guests") + " on " + WHEN.format(instant.atZone(zone));
    }

    private static String hallLine(Map<String, Object> h) {
        Object date = h.get("event_date");
        LocalDate day = date instanceof java.sql.Date d ? d.toLocalDate() : (LocalDate) date;
        return DAY.format(day) + " (" + h.get("guest_count") + " guests)";
    }

    /** "₹540" for whole rupees, "₹249.50" otherwise, with Indian digit grouping. */
    static String inr(Object amount) {
        if (amount == null) return "an amount";
        BigDecimal value = amount instanceof BigDecimal b ? b : new BigDecimal(amount.toString());
        boolean whole = value.stripTrailingZeros().scale() <= 0;
        String plain = value.setScale(whole ? 0 : 2, RoundingMode.HALF_UP).toPlainString();
        int dot = plain.indexOf('.');
        String rupees = dot < 0 ? plain : plain.substring(0, dot);
        StringBuilder grouped = new StringBuilder(rupees.length() > 3 ? rupees.substring(rupees.length() - 3) : rupees);
        for (int end = rupees.length() - 3; end > 0; end -= 2) {
            grouped.insert(0, rupees.substring(Math.max(0, end - 2), end) + ",");
        }
        return "₹" + grouped + (dot < 0 ? "" : plain.substring(dot));
    }
}
