package in.caffinogrand.api.support;

import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.util.UUID;

/**
 * Deterministic business rows for the Phase 10 tests (customers, reports, dashboard, notifications),
 * inserted with plain SQL so each row is exactly what the test says, at exactly the given time.
 * Every row satisfies the real database constraints. Nothing here is real or invented business data
 * outside the throw-away test database.
 */
public final class BusinessFixtures {

    private final JdbcTemplate jdbc;
    private int sequence;

    public BusinessFixtures(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static java.sql.Timestamp ts(Instant at) {
        return at == null ? null : java.sql.Timestamp.from(at);
    }

    /** A customer registered at {@code registeredAt}; returns customers.id. */
    public UUID customer(String phoneE164, String name, Instant registeredAt) {
        UUID userId = jdbc.queryForObject("""
                insert into users (user_type, status, phone_e164, phone_verified_at, created_at)
                values ('CUSTOMER', 'ACTIVE', ?, ?, ?) returning id""", UUID.class, phoneE164, ts(registeredAt), ts(registeredAt));
        jdbc.update("insert into user_roles (user_id, role_id) select ?, id from roles where code = 'CUSTOMER'", userId);
        return jdbc.queryForObject("insert into customers (user_id, full_name, created_at) values (?, ?, ?) returning id",
                UUID.class, userId, name, ts(registeredAt));
    }

    public UUID staffUser(String email) {
        UUID userId = jdbc.queryForObject("""
                insert into users (user_type, status, email, email_verified_at, password_hash, password_changed_at)
                values ('STAFF', 'ACTIVE', ?, now(), '{bcrypt}$2a$10$abcdefghijklmnopqrstuuJ0123456789abcdefghijklmnopqrs', now())
                returning id""", UUID.class, email);
        jdbc.update("insert into staff (user_id, display_name) values (?, ?)", userId, email);
        return userId;
    }

    public UUID category(String name) {
        return jdbc.queryForObject("insert into food_categories (name, slug, sort_order) values (?, ?, ?) returning id", UUID.class,
                name, slug(name), ++sequence);
    }

    public UUID dish(UUID categoryId, String name, String price) {
        return jdbc.queryForObject("""
                insert into menu_items (category_id, name, slug, diet_type, base_price) values (?, ?, ?, 'VEG', ?::numeric) returning id""",
                UUID.class, categoryId, name, slug(name), price);
    }

    /**
     * An order with one line. {@code discount} is subtracted from the total (0 for none).
     *
     * @param status        PLACED, ACCEPTED, PREPARING, READY, COMPLETED, REJECTED, CANCELLED or PENDING_PAYMENT
     * @param fulfilment    SELF_PICKUP or DRIVE_IN
     * @param paymentMethod ONLINE or PAY_AT_PICKUP
     */
    public UUID order(UUID customerId, Instant placedAt, String status, String fulfilment, String paymentMethod,
                      UUID dishId, String dishName, String unitPrice, int quantity, String discount) {
        String key = "fx-" + (++sequence) + "-" + UUID.randomUUID();
        boolean closed = status.equals("REJECTED") || status.equals("CANCELLED");
        UUID orderId = jdbc.queryForObject("""
                insert into orders (customer_id, customer_name, customer_phone_e164, fulfilment_type, status, payment_method,
                                    subtotal_amount, discount_amount, total_amount, idempotency_key, placed_at, created_at,
                                    completed_at, cancelled_at)
                values (?, 'Fixture Guest', '+919000000001', ?, ?, ?, ?::numeric * ?, ?::numeric, ?::numeric * ? - ?::numeric, ?, ?, ?, ?, ?)
                returning id""", UUID.class, customerId, fulfilment, status, paymentMethod, unitPrice, quantity, discount,
                unitPrice, quantity, discount, key, status.equals("PENDING_PAYMENT") ? null : ts(placedAt), ts(placedAt),
                status.equals("COMPLETED") ? ts(placedAt.plusSeconds(1800)) : null, closed ? ts(placedAt.plusSeconds(600)) : null);
        jdbc.update("""
                insert into order_items (order_id, menu_item_id, item_name, diet_type, unit_price, quantity, line_total, created_at)
                values (?, ?, ?, 'VEG', ?::numeric, ?, ?::numeric * ?, ?)""", orderId, dishId, dishName, unitPrice, quantity, unitPrice,
                quantity, ts(placedAt));
        if (fulfilment.equals("DRIVE_IN")) {
            jdbc.update("insert into pickup_details (order_id, method, vehicle_number) values (?, 'DRIVE_IN', 'TS02AB1234')", orderId);
        } else {
            jdbc.update("insert into pickup_details (order_id, method) values (?, 'SELF_PICKUP')", orderId);
        }
        return orderId;
    }

    /**
     * A payment for an order.
     *
     * @param method   RAZORPAY, CASH or UPI_AT_COUNTER (counter methods are recorded as collected by {@code staffUserId})
     * @param status   CREATED, FAILED, CANCELLED, AUTHORIZED, CAPTURED, PARTIALLY_REFUNDED or REFUNDED
     * @param refunded amount already refunded ("0" unless the status says so)
     * @param at       capture time for received money; creation time otherwise
     */
    public UUID orderPayment(UUID orderId, String method, String status, String amount, String refunded, Instant at, UUID staffUserId) {
        boolean received = status.equals("CAPTURED") || status.equals("PARTIALLY_REFUNDED") || status.equals("REFUNDED");
        boolean online = method.equals("RAZORPAY");
        String key = "fx-pay-" + (++sequence) + "-" + UUID.randomUUID();
        UUID id = jdbc.queryForObject("""
                insert into payments (purpose, order_id, method, status, amount, amount_refunded, razorpay_order_id, idempotency_key,
                                      collected_by_user_id, collected_at, captured_at, created_at)
                values ('ORDER', ?, ?, ?, ?::numeric, ?::numeric, ?, ?, ?, ?, ?, ?) returning id""", UUID.class,
                orderId, method, status, amount, refunded, online ? "order_FIXTURE" + sequence : null, key,
                online ? null : staffUserId, online ? null : ts(at), received ? ts(at) : null, ts(at));
        if (received) {
            jdbc.update("update orders set payment_status = ? where id = ?",
                    status.equals("CAPTURED") ? "PAID" : status, orderId);
        } else if (status.equals("FAILED")) {
            jdbc.update("update orders set payment_status = 'FAILED' where id = ?", orderId);
        }
        return id;
    }

    /** A refund row. The payment's refunded total is set by {@link #orderPayment}; this records when it happened. */
    public void refund(UUID paymentId, String amount, String status, Instant at) {
        jdbc.update("""
                insert into refunds (payment_id, amount, status, reason, idempotency_key, source, processed_at, created_at)
                values (?, ?::numeric, ?, 'Fixture refund', ?, 'ORDER_REJECTED', ?, ?)""", paymentId, amount, status,
                "fx-ref-" + (++sequence) + "-" + UUID.randomUUID(), status.equals("PROCESSED") ? ts(at) : null, ts(at));
    }

    /** @param status PENDING_APPROVAL, CONFIRMED, SEATED, COMPLETED, CANCELLED, DECLINED or NO_SHOW */
    public UUID tableBooking(UUID customerId, String phoneE164, Instant startsAt, int guests, String status, Instant createdAt) {
        return jdbc.queryForObject("""
                insert into table_bookings (customer_id, guest_name, guest_phone_e164, party_size, starts_at, ends_at, status, source,
                                            requires_approval, cancelled_at, created_at)
                values (?, 'Fixture Guest', ?, ?, ?, ?, ?, 'ONLINE', ?, ?, ?) returning id""", UUID.class, customerId, phoneE164, guests,
                ts(startsAt), ts(startsAt.plusSeconds(3600)), status, status.equals("PENDING_APPROVAL"),
                status.equals("CANCELLED") ? ts(createdAt) : null, ts(createdAt));
    }

    /**
     * A party hall enquiry that does not hold the hall.
     *
     * @param status REQUESTED, QUOTED, REJECTED, CANCELLED or EXPIRED
     */
    public UUID hallEnquiry(UUID customerId, String phoneE164, java.time.LocalDate eventDate, int guests, String status,
                            String quotedAmount, Instant createdAt) {
        return jdbc.queryForObject("""
                insert into party_hall_bookings (party_hall_id, customer_id, contact_name, contact_phone_e164, event_type, event_date,
                                                 guest_count, status, source, quoted_amount, cancelled_at, created_at)
                select id, ?, 'Fixture Host', ?, 'BIRTHDAY', ?, ?, ?, 'ONLINE', ?::numeric, ?, ? from party_halls limit 1
                returning id""", UUID.class, customerId, phoneE164, java.sql.Date.valueOf(eventDate), guests, status, quotedAmount,
                status.equals("CANCELLED") ? ts(createdAt) : null, ts(createdAt));
    }

    /** A manual (staff-recorded) hall payment that was received. */
    public void hallPaymentReceived(UUID enquiryId, String kind, String method, String amount, Instant at, UUID staffUserId) {
        jdbc.update("""
                insert into booking_payments (party_hall_booking_id, kind, method, status, amount, reference, received_at,
                                              recorded_by_user_id, created_at)
                values (?, ?, ?, 'RECEIVED', ?::numeric, ?, ?, ?, ?)""", enquiryId, kind, method, amount, "FX-" + (++sequence), ts(at),
                staffUserId, ts(at));
    }

    private String slug(String name) {
        return name.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "") + "-" + (++sequence);
    }
}
