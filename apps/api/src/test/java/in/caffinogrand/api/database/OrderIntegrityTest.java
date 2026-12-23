package in.caffinogrand.api.database;

import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.marketing.domain.Coupon;
import in.caffinogrand.api.marketing.domain.CouponRedemption;
import in.caffinogrand.api.marketing.domain.DiscountType;
import in.caffinogrand.api.menu.domain.CustomizationKind;
import in.caffinogrand.api.menu.domain.FoodCategory;
import in.caffinogrand.api.menu.domain.MenuCustomization;
import in.caffinogrand.api.menu.domain.MenuItem;
import in.caffinogrand.api.menu.repository.MenuItemRepository;
import in.caffinogrand.api.orders.domain.*;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.orders.repository.OrderStatusHistoryRepository;
import in.caffinogrand.api.support.DatabaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Tests 1, 2, 6, 8, 9: relationships, constraints, rollback, order items and foreign keys. */
class OrderIntegrityTest extends DatabaseIntegrationTest {

    @Autowired
    OrderRepository orders;
    @Autowired
    OrderStatusHistoryRepository history;
    @Autowired
    MenuItemRepository menuItems;
    @Autowired
    in.caffinogrand.api.marketing.repository.CouponRepository coupons;

    @Test
    void orderAggregatePersistsItemsCustomisationsPickupAndHistoryTogether() {
        UUID orderId = inTx(() -> {
            Customer customer = newCustomer("+919000000001");
            MenuItem item = newMenuItem("dish-a", "200.00");
            MenuCustomization full = item.addCustomization(CustomizationKind.PORTION, "Full", new BigDecimal("320.00"));
            MenuCustomization extra = item.addCustomization(CustomizationKind.ADD_ON, "Extra raita", new BigDecimal("30.00"));
            em.flush();

            Order order = new Order();
            order.setCustomer(customer);
            order.setCustomerName("Test Customer");
            order.setCustomerPhoneE164("+919000000001");
            order.setFulfilmentType(FulfilmentType.DRIVE_IN);
            order.setStatus(OrderStatus.PENDING_PAYMENT);
            order.setPaymentMethod(OrderPaymentMethod.ONLINE);
            order.setIdempotencyKey(UUID.randomUUID().toString());

            BigDecimal unit = full.getPriceAmount().add(extra.getPriceAmount()); // 350.00
            OrderItem line = order.addItem(OrderItem.snapshotOf(item, unit, 2));
            line.addCustomization(OrderItemCustomization.snapshotOf(full));
            line.addCustomization(OrderItemCustomization.snapshotOf(extra));

            PickupDetails pickup = new PickupDetails(PickupMethod.DRIVE_IN);
            pickup.setVehicleNumber("TS02AB1234");
            order.attachPickupDetails(pickup);

            order.setSubtotalAmount(new BigDecimal("700.00"));
            order.setTotalAmount(new BigDecimal("700.00"));
            order.transitionTo(OrderStatus.PENDING_PAYMENT, ActorType.CUSTOMER, customer.getUser(), null);
            em.persist(order);
            return order.getId();
        });

        inTx(() -> {
            Order order = orders.findById(orderId).orElseThrow();
            assertThat(order.getOrderNumber()).isPositive();
            assertThat(order.getItems()).singleElement().satisfies(line -> {
                assertThat(line.getLineTotal()).isEqualByComparingTo("700.00");
                assertThat(line.getCustomizations()).extracting(OrderItemCustomization::getName)
                        .containsExactlyInAnyOrder("Full", "Extra raita");
            });
            assertThat(order.getPickupDetails().getVehicleNumber()).isEqualTo("TS02AB1234");
            assertThat(order.getStatusHistory()).singleElement()
                    .extracting(OrderStatusHistory::getToStatus).isEqualTo(OrderStatus.PENDING_PAYMENT);
        });
    }

    @Test
    void orderLinesKeepThePriceAndNameSnapshotWhenTheMenuChanges() {
        UUID[] ids = inTx(() -> {
            MenuItem item = newMenuItem("dish-b", "150.00");
            Order order = newOrder(newCustomer("+919000000001"), item, 1);
            return new UUID[]{order.getId(), item.getId()};
        });
        inTx(() -> {
            MenuItem item = menuItems.findById(ids[1]).orElseThrow();
            item.setBasePrice(new BigDecimal("180.00"));
            item.setName("Renamed dish");
        });
        inTx(() -> {
            OrderItem line = orders.findById(ids[0]).orElseThrow().getItems().getFirst();
            assertThat(line.getUnitPrice()).isEqualByComparingTo("150.00");
            assertThat(line.getItemName()).isEqualTo("Item dish-b");
        });
    }

    @Test
    void inconsistentAmountsAreRejected() {
        assertViolates("ck_orders_total", () -> inTx(() -> {
            Order order = newOrder(newCustomer("+919000000001"), newMenuItem("dish-c", "100.00"), 1);
            order.setTotalAmount(new BigDecimal("90.00"));
        }));
        assertViolates("ck_oi_line_total", () -> inTx(() -> {
            Order order = newOrder(newCustomer("+919000000002"), newMenuItem("dish-d", "100.00"), 1);
            OrderItem bad = OrderItem.snapshotOf(order.getItems().getFirst().getMenuItem(), new BigDecimal("100.00"), 2);
            bad.setLineTotal(new BigDecimal("150.00"));
            order.addItem(bad);
        }));
        assertViolates("ck_oi_quantity", () -> inTx(() ->
                newOrder(newCustomer("+919000000003"), newMenuItem("dish-e", "100.00"), 0)));
    }

    @Test
    void driveInRequiresAVehicleAndALineHasAtMostOnePortion() {
        assertViolates("ck_pd_drive_in_vehicle", () -> inTx(() -> {
            Order order = newOrder(newCustomer("+919000000001"), newMenuItem("dish-f", "100.00"), 1);
            order.attachPickupDetails(new PickupDetails(PickupMethod.DRIVE_IN));
        }));
        assertViolates("ux_oic_one_portion", () -> inTx(() -> {
            MenuItem item = newMenuItem("dish-g", "100.00");
            MenuCustomization half = item.addCustomization(CustomizationKind.PORTION, "Half", new BigDecimal("100.00"));
            MenuCustomization full = item.addCustomization(CustomizationKind.PORTION, "Full", new BigDecimal("180.00"));
            em.flush();
            Order order = newOrder(newCustomer("+919000000002"), item, 1);
            order.getItems().getFirst().addCustomization(OrderItemCustomization.snapshotOf(half));
            order.getItems().getFirst().addCustomization(OrderItemCustomization.snapshotOf(full));
        }));
    }

    @Test
    void duplicateCheckoutWithTheSameIdempotencyKeyIsRejected() {
        String key = UUID.randomUUID().toString();
        inTx(() -> newOrder(newCustomer("+919000000001"), newMenuItem("dish-h", "100.00"), 1, key));
        assertViolates("ux_orders_idempotency", () -> inTx(() ->
                newOrder(newCustomer("+919000000002"), newMenuItem("dish-i", "100.00"), 1, key)));
        assertThat(orders.findByIdempotencyKey(key)).isPresent();
    }

    @Test
    void failureInsideATransactionRollsBackTheWholeOrder() {
        long before = orders.count();
        assertViolates("ck_oi_quantity", () -> inTx(() -> {
            Order order = newOrder(newCustomer("+919000000001"), newMenuItem("dish-j", "100.00"), 1);
            order.transitionTo(OrderStatus.PLACED, ActorType.CUSTOMER, null, null);
            OrderItem bad = OrderItem.snapshotOf(order.getItems().getFirst().getMenuItem(), new BigDecimal("1.00"), 1);
            bad.setQuantity(-1);
            bad.setLineTotal(new BigDecimal("-1.00"));
            order.addItem(bad);
        }));
        assertThat(orders.count()).isEqualTo(before);
        assertThat(history.count()).isZero();
        assertThat(jdbc.queryForObject("select count(*) from customers", Long.class)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from menu_items", Long.class)).isZero();
    }

    @Test
    void foreignKeysProtectReferencedRowsAndCascadeOwnedRows() {
        UUID[] ids = inTx(() -> {
            MenuItem item = newMenuItem("dish-k", "100.00");
            Order order = newOrder(newCustomer("+919000000001"), item, 1);
            return new UUID[]{order.getId(), item.getId(), item.getCategory().getId()};
        });
        // A category that still has items cannot be deleted (RESTRICT).
        assertViolates("menu_items_category_id_fkey", () -> jdbc.update("delete from food_categories where id = ?", ids[2]));
        // A customer with orders cannot be deleted (RESTRICT); anonymise instead.
        assertViolates("orders_customer_id_fkey", () -> jdbc.update("delete from customers"));
        // Unknown references are rejected.
        assertViolates("order_items_order_id_fkey", () -> jdbc.update("""
                insert into order_items (order_id, item_name, diet_type, unit_price, quantity, line_total)
                values (gen_random_uuid(), 'x', 'VEG', 1, 1, 1)"""));
        // Hard-deleting a menu item keeps the order line (snapshot) and clears the link.
        jdbc.update("delete from menu_items where id = ?", ids[1]);
        assertThat(jdbc.queryForObject("select count(*) from order_items where order_id = ? and menu_item_id is null",
                Long.class, ids[0])).isEqualTo(1);
        // Deleting an order removes its lines (owned rows cascade).
        jdbc.update("delete from orders where id = ?", ids[0]);
        assertThat(jdbc.queryForObject("select count(*) from order_items", Long.class)).isZero();
    }

    @Test
    void couponCodesAreCaseInsensitiveAndUsedOncePerOrder() {
        inTx(() -> em.persist(new Coupon("WELCOME10", DiscountType.PERCENT, new BigDecimal("10"))));
        assertThat(coupons.findByCode("welcome10")).isPresent();
        assertThat(inTx(() -> coupons.findByCodeForUpdate("Welcome10"))).isPresent();
        assertViolates("ux_coupons_code", () -> inTx(() ->
                em.persist(new Coupon("welcome10", DiscountType.FLAT, new BigDecimal("50")))));
        assertViolates("ck_coupons_value", () -> inTx(() ->
                em.persist(new Coupon("TOO-MUCH", DiscountType.PERCENT, new BigDecimal("150")))));

        assertViolates("ux_coupon_redemptions_order", () -> inTx(() -> {
            Coupon coupon = em.createQuery("select c from Coupon c", Coupon.class).getSingleResult();
            Customer customer = newCustomer("+919000000001");
            Order order = newOrder(customer, newMenuItem("dish-l", "100.00"), 1);
            em.persist(new CouponRedemption(coupon, order, customer, new BigDecimal("10.00")));
            em.persist(new CouponRedemption(coupon, order, customer, new BigDecimal("10.00")));
        }));
    }

    @Test
    void menuRulesAreEnforced() {
        inTx(() -> em.persist(new FoodCategory("Starters", "starters")));
        assertViolates("ux_food_categories_name", () -> inTx(() -> em.persist(new FoodCategory("STARTERS", "starters-2"))));
        assertViolates("ux_mc_one_default_portion", () -> inTx(() -> {
            MenuItem item = newMenuItem("dish-m", "100.00");
            item.addCustomization(CustomizationKind.PORTION, "Half", new BigDecimal("60.00")).setDefaultOption(true);
            item.addCustomization(CustomizationKind.PORTION, "Full", new BigDecimal("100.00")).setDefaultOption(true);
        }));
        assertViolates("ck_mi_price", () -> inTx(() -> newMenuItem("dish-n", "-1.00")));
    }
}
