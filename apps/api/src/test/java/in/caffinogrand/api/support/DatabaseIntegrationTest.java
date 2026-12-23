package in.caffinogrand.api.support;

import in.caffinogrand.api.bookings.domain.BookingSource;
import in.caffinogrand.api.bookings.domain.RestaurantTable;
import in.caffinogrand.api.bookings.domain.TableBooking;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.common.config.JpaConfig;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.menu.domain.DietType;
import in.caffinogrand.api.menu.domain.FoodCategory;
import in.caffinogrand.api.menu.domain.MenuItem;
import in.caffinogrand.api.orders.domain.FulfilmentType;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderItem;
import in.caffinogrand.api.orders.domain.OrderPaymentMethod;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.EntityManager;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.postgresql.util.PSQLException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.fail;

/**
 * Base for PostgreSQL-backed integration tests (Testcontainers, real Flyway migrations).
 *
 * <p>Tests are NOT wrapped in a rolled-back transaction: each step commits through
 * {@link #inTx}, so constraints, deferred triggers and concurrent transactions behave exactly as
 * in production. Business tables are truncated after each test; seeded reference data
 * (roles, permissions, settings, party hall) is kept.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({PostgresTestcontainer.class, JpaConfig.class})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
public abstract class DatabaseIntegrationTest {

    protected static final Instant T0 = Instant.parse("2030-01-10T13:30:00Z"); // 19:00 IST

    @Autowired
    protected EntityManager em;
    @Autowired
    private PlatformTransactionManager transactionManager;
    @Autowired
    private DataSource dataSource;

    protected TransactionTemplate tx;
    protected JdbcTemplate jdbc;

    @BeforeEach
    void setUpSupport() {
        tx = new TransactionTemplate(transactionManager);
        jdbc = new JdbcTemplate(dataSource);
    }

    @AfterEach
    void truncateBusinessTables() {
        jdbc.execute("""
                TRUNCATE users, customers, customer_addresses, customer_notification_preferences, staff,
                         user_roles, verification_codes, business_hours, restaurant_tables, party_hall_packages,
                         food_categories, menu_items, menu_customizations, menu_item_availability,
                         coupons, orders, order_items, order_item_customizations, order_status_history,
                         pickup_details, coupon_redemptions, table_bookings, table_booking_tables,
                         table_booking_history, party_hall_bookings, party_hall_booking_history,
                         payments, payment_transactions, refunds, payment_webhook_events, booking_payments,
                         notifications, reviews, audit_logs
                CASCADE""");
    }

    // ------------------------------------------------------------------ transactions

    protected <T> T inTx(Supplier<T> work) {
        return tx.execute(status -> work.get());
    }

    protected void inTx(Runnable work) {
        tx.executeWithoutResult(status -> work.run());
    }

    /** Asserts that the call fails because of the named database constraint. */
    protected static void assertViolates(String constraintName, ThrowingCallable call) {
        assertThatThrownBy(call).satisfies(ex -> {
            for (Throwable t = ex; t != null; t = t.getCause()) {
                if (t instanceof PSQLException pg && pg.getServerErrorMessage() != null
                        && constraintName.equals(pg.getServerErrorMessage().getConstraint())) {
                    return;
                }
                if (t.getMessage() != null && t.getMessage().contains(constraintName)) {
                    return;
                }
            }
            fail("Expected violation of " + constraintName + " but got: " + ex);
        });
    }

    // ------------------------------------------------------------------ fixtures (call inside inTx)

    protected Customer newCustomer(String phone) {
        User user = User.customer(phone);
        em.persist(user);
        Customer customer = new Customer(user);
        customer.setFullName("Test Customer");
        em.persist(customer);
        return customer;
    }

    protected User newStaffUser(String email) {
        User user = User.staff(email);
        user.setPasswordHash("{bcrypt}$2a$10$abcdefghijklmnopqrstuuJ0123456789abcdefghijklmnopqrs");
        em.persist(user);
        return user;
    }

    protected RestaurantTable newTable(String code) {
        RestaurantTable table = new RestaurantTable(code, 4);
        em.persist(table);
        return table;
    }

    protected TableBooking newBooking(String phone, Instant start, Instant end, TableBookingStatus status,
                                      RestaurantTable... tables) {
        TableBooking booking = new TableBooking();
        booking.setGuestName("Guest " + phone);
        booking.setGuestPhoneE164(phone);
        booking.setPartySize(2);
        booking.setStartsAt(start);
        booking.setEndsAt(end);
        booking.setStatus(status);
        booking.setSource(BookingSource.ONLINE);
        if (status == TableBookingStatus.CANCELLED) {
            booking.setCancelledAt(Instant.now());
        }
        for (RestaurantTable table : tables) {
            booking.allocate(em.getReference(RestaurantTable.class, table.getId()));
        }
        em.persist(booking);
        return booking;
    }

    protected MenuItem newMenuItem(String slug, String price) {
        FoodCategory category = new FoodCategory("Category " + slug, "cat-" + slug);
        em.persist(category);
        MenuItem item = new MenuItem(category, "Item " + slug, slug, DietType.VEG, new BigDecimal(price));
        em.persist(item);
        return item;
    }

    /** A placed self-pickup order with one line; totals are consistent. */
    protected Order newOrder(Customer customer, MenuItem item, int quantity) {
        return newOrder(customer, item, quantity, UUID.randomUUID().toString());
    }

    protected Order newOrder(Customer customer, MenuItem item, int quantity, String idempotencyKey) {
        Order order = new Order();
        order.setCustomer(customer);
        order.setCustomerName("Test Customer");
        order.setCustomerPhoneE164(customer.getUser().getPhoneE164());
        order.setFulfilmentType(FulfilmentType.SELF_PICKUP);
        order.setStatus(OrderStatus.PLACED);
        order.setPaymentMethod(OrderPaymentMethod.ONLINE);
        order.setIdempotencyKey(idempotencyKey);
        OrderItem line = OrderItem.snapshotOf(item, item.getBasePrice(), quantity);
        order.addItem(line);
        order.setSubtotalAmount(line.getLineTotal());
        order.setTotalAmount(line.getLineTotal());
        em.persist(order);
        return order;
    }
}
