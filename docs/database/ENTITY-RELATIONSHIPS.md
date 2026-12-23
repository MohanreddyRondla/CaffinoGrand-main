# Entity relationships

There are 39 tables, each mapped to one JPA entity (`apps/api/src/main/java/in/caffinogrand/api/<module>/domain`). Every entity has a Spring Data repository in `<module>/repository`.

**Delete behaviour.** RESTRICT means the parent cannot be deleted while children exist. CASCADE means the children are deleted with the parent. SET NULL keeps the child and clears the link.

## Entity → module → table

| Entity | Module | Table | Base |
|---|---|---|---|
| User, Role, Permission | users | users, roles, permissions | mutable |
| UserRole, RolePermission | users | user_roles, role_permissions | append-only |
| Customer, CustomerAddress, CustomerNotificationPreference | customers | customers, customer_addresses, customer_notification_preferences | mutable |
| Staff | staff | staff | mutable |
| VerificationCode | auth | verification_codes | mutable |
| RestaurantSettings, BusinessHours | settings | restaurant_settings, business_hours | mutable |
| RestaurantTable, TableBooking | bookings | restaurant_tables, table_bookings | mutable |
| TableBookingTable, TableBookingHistory | bookings | table_booking_tables, table_booking_history | append-only |
| PartyHall, PartyHallPackage, PartyHallBooking, BookingPayment | partyhall | party_halls, party_hall_packages, party_hall_bookings, booking_payments | mutable |
| PartyHallBookingHistory | partyhall | party_hall_booking_history | append-only |
| FoodCategory, MenuItem, MenuCustomization, MenuItemAvailability | menu | food_categories, menu_items, menu_customizations, menu_item_availability | mutable |
| Order, OrderItem, PickupDetails | orders | orders, order_items, pickup_details | mutable |
| OrderItemCustomization, OrderStatusHistory | orders | order_item_customizations, order_status_history | append-only |
| Payment, Refund, PaymentWebhookEvent | payments | payments, refunds, payment_webhook_events | mutable |
| PaymentTransaction | payments | payment_transactions | append-only |
| Coupon, CouponRedemption, Review | marketing | coupons, coupon_redemptions, reviews | mutable |
| Notification | notifications | notifications | mutable |
| AuditLog | audit | audit_logs | append-only, immutable |

There are two entities beyond the requested list:
- **PartyHallPackage** is used by the approved Party Hall page and enquiry form.
- **TableBookingTable** is the allocation join that lets one booking use several tables, and it carries the double-booking constraint.

The "mutable" base (`BaseEntity`) provides `id`, `created_at`, `updated_at` and the optimistic-lock `version`. The "append-only" base (`AppendOnlyEntity`) provides only `id` and `created_at`.

## Relationships

### Identity
| From | To | Cardinality | FK | On delete |
|---|---|---|---|---|
| customers | users | 1 : 1 | customers.user_id (unique) | RESTRICT |
| staff | users | 1 : 1 | staff.user_id (unique) | RESTRICT |
| user_roles | users / roles | N : 1 / N : 1 | user_id, role_id (unique pair) | CASCADE / RESTRICT |
| role_permissions | roles / permissions | N : 1 / N : 1 | role_id, permission_id (unique pair) | CASCADE / CASCADE |
| customer_addresses | customers | N : 1 | customer_id | CASCADE |
| customer_notification_preferences | customers | N : 1 | customer_id (unique with channel, category) | CASCADE |

Users are never hard-deleted while they own data. A customer data-deletion request anonymises the user: it sets `deleted_at`, clears the phone and email, and keeps the order history.

### Menu
| From | To | Cardinality | FK | On delete |
|---|---|---|---|---|
| menu_items | food_categories | N : 1 | category_id | RESTRICT |
| menu_customizations | menu_items | N : 1 | menu_item_id | CASCADE |
| menu_item_availability | menu_items | N : 1 | menu_item_id | CASCADE |

Menu items and customisations are archived (`archived_at`), not deleted.

### Orders
| From | To | Cardinality | FK | On delete |
|---|---|---|---|---|
| orders | customers | N : 1 (optional) | customer_id | RESTRICT |
| orders | coupons | N : 1 (optional) | coupon_id | RESTRICT |
| order_items | orders | N : 1 (1..N per order) | order_id | CASCADE |
| order_items | menu_items | N : 1 (optional) | menu_item_id | SET NULL (snapshot kept) |
| order_item_customizations | order_items | N : 1 | order_item_id | CASCADE |
| order_item_customizations | menu_customizations | N : 1 (optional) | menu_customization_id | SET NULL |
| order_status_history | orders | N : 1 | order_id | CASCADE |
| pickup_details | orders | 1 : 1 | order_id (unique) | CASCADE |
| coupon_redemptions | orders | 1 : 1 | order_id (unique) | CASCADE |
| coupon_redemptions | coupons / customers | N : 1 | coupon_id / customer_id | RESTRICT / SET NULL |
| reviews | customers / orders | N : 1 / 1 : 1 | customer_id / order_id (unique when set) | CASCADE / SET NULL |

### Payments
| From | To | Cardinality | FK | On delete |
|---|---|---|---|---|
| payments | orders | N : 1 (attempts) | order_id | RESTRICT |
| payments | party_hall_bookings | N : 1 | party_hall_booking_id | RESTRICT |
| payment_transactions | payments | N : 1 | payment_id | RESTRICT |
| refunds | payments | N : 1 | payment_id | RESTRICT |
| payment_webhook_events | payments | N : 1 (optional) | payment_id | SET NULL |
| booking_payments | party_hall_bookings | N : 1 | party_hall_booking_id | RESTRICT |
| booking_payments | payments | 1 : 1 (optional) | payment_id (unique) | RESTRICT |

Financial rows are never cascaded away. An order that has payments cannot be deleted.

### Reservations
| From | To | Cardinality | FK | On delete |
|---|---|---|---|---|
| table_bookings | customers | N : 1 (optional: phone and walk-in bookings) | customer_id | SET NULL |
| table_booking_tables | table_bookings | N : 1 | (booking_id, booking_status, starts_at, ends_at), composite, **ON UPDATE CASCADE** | CASCADE |
| table_booking_tables | restaurant_tables | N : 1 | table_id (unique with booking_id) | RESTRICT |
| table_booking_history | table_bookings | N : 1 | booking_id | CASCADE |
| party_hall_bookings | party_halls | N : 1 | party_hall_id | RESTRICT |
| party_hall_bookings | party_hall_packages | N : 1 (optional) | package_id | SET NULL |
| party_hall_bookings | customers | N : 1 (optional) | customer_id | SET NULL |
| party_hall_booking_history | party_hall_bookings | N : 1 | booking_id | CASCADE |

### Operations
| From | To | FK | On delete |
|---|---|---|---|
| notifications | users | user_id | SET NULL |
| audit_logs | users | actor_user_id | SET NULL (the only change the append-only trigger allows) |

## JPA mapping notes

- All associations are `LAZY`. Aggregates cascade to the rows they own:
  - Order → items, pickup details and history
  - OrderItem → customisations
  - TableBooking → allocations and history
  - MenuItem → customisations and availability
  - PartyHall → packages
  - Role → permissions
  - User → roles
- Status changes go through `transitionTo(...)` on Order, TableBooking and PartyHallBooking. It updates the status and appends a history row in the same transaction.
- Some columns are maintained by the database and mapped read-only (`insertable = false, updatable = false`):
  - `order_number`, `booking_number` and `enquiry_number` (sequences, read back with `@Generated`)
  - `party_hall_bookings.advance_paid_amount` (trigger)
  - the synced copies in `table_booking_tables`
- Email and coupon-code lookups use native queries with `cast(:x as citext)`. A plain derived query binds `varchar`, which makes PostgreSQL compare case-sensitively; this was caught by a test.
