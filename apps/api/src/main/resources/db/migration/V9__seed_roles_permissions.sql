-- =====================================================================================
-- V9: seed roles and permissions (reference data, needed in every environment).
-- No users, passwords or credentials are created here. The first Owner account is
-- created with a one-off bootstrap command in Phase 3.
-- =====================================================================================

INSERT INTO roles (code, name, description, system_role)
VALUES ('OWNER', 'Owner', 'Full access, including settings, staff and payments.', true),
       ('MANAGER', 'Manager', 'Runs daily operations: orders, bookings, party hall, menu, customers and reports.', true),
       ('KITCHEN_STAFF', 'Kitchen staff', 'Limited access to the operational Orders board.', true),
       ('CUSTOMER', 'Customer', 'Website customer verified by mobile OTP.', true);

INSERT INTO permissions (code, module, description)
VALUES ('dashboard.view', 'dashboard', 'View the admin overview'),
       ('orders.view', 'orders', 'View the orders board and order details'),
       ('orders.accept', 'orders', 'Accept new orders'),
       ('orders.reject', 'orders', 'Reject orders (triggers a refund for online payments)'),
       ('orders.prepare', 'orders', 'Move orders to Preparing / Ready'),
       ('orders.hand_over', 'orders', 'Mark orders as handed over'),
       ('orders.pause', 'orders', 'Pause or resume new online orders'),
       ('orders.collect_payment', 'orders', 'Record cash / UPI collected at pickup'),
       ('payments.view', 'payments', 'View payments and transactions'),
       ('payments.refund', 'payments', 'Initiate refunds'),
       ('menu.view', 'menu', 'View the menu in the admin'),
       ('menu.manage', 'menu', 'Create and edit categories, items, prices and customisations'),
       ('menu.toggle_availability', 'menu', 'Mark items available / unavailable'),
       ('table_bookings.view', 'table_bookings', 'View table bookings'),
       ('table_bookings.manage', 'table_bookings', 'Approve, decline, seat, complete and create bookings'),
       ('tables.manage', 'table_bookings', 'Manage restaurant tables and slot capacity'),
       ('party_hall.view', 'party_hall', 'View party hall enquiries'),
       ('party_hall.manage', 'party_hall', 'Quote, approve, confirm and cancel party hall bookings'),
       ('party_hall.record_payment', 'party_hall', 'Record party hall advance payments'),
       ('customers.view', 'customers', 'View customers'),
       ('customers.export', 'customers', 'Export customer data (CSV)'),
       ('reports.view', 'reports', 'View reports and analytics'),
       ('coupons.manage', 'coupons', 'Create and edit coupons'),
       ('reviews.moderate', 'reviews', 'Publish or hide customer reviews'),
       ('settings.view', 'settings', 'View restaurant settings'),
       ('settings.manage', 'settings', 'Change restaurant, ordering, tax, booking and payment settings'),
       ('staff.view', 'staff', 'View staff accounts'),
       ('staff.manage', 'staff', 'Create, disable and assign roles to staff'),
       ('audit.view', 'audit', 'View audit logs'),
       ('customer.profile.manage', 'customer', 'Manage own profile and preferences'),
       ('customer.orders.place', 'customer', 'Place and track own orders'),
       ('customer.bookings.create', 'customer', 'Create and manage own table and party hall bookings'),
       ('customer.reviews.write', 'customer', 'Review own completed orders');

-- OWNER: every staff permission.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
         CROSS JOIN permissions p
WHERE r.code = 'OWNER'
  AND p.module <> 'customer';

-- MANAGER: operations; no staff management, settings changes or audit access.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
         JOIN permissions p ON p.code IN (
                                          'dashboard.view',
                                          'orders.view', 'orders.accept', 'orders.reject', 'orders.prepare',
                                          'orders.hand_over', 'orders.pause', 'orders.collect_payment',
                                          'payments.view', 'payments.refund',
                                          'menu.view', 'menu.manage', 'menu.toggle_availability',
                                          'table_bookings.view', 'table_bookings.manage', 'tables.manage',
                                          'party_hall.view', 'party_hall.manage', 'party_hall.record_payment',
                                          'customers.view', 'reports.view', 'coupons.manage', 'reviews.moderate',
                                          'settings.view', 'staff.view')
WHERE r.code = 'MANAGER';

-- KITCHEN_STAFF: operational Orders board only.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
         JOIN permissions p ON p.code IN ('orders.view', 'orders.accept', 'orders.prepare', 'orders.hand_over')
WHERE r.code = 'KITCHEN_STAFF';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
         CROSS JOIN permissions p
WHERE r.code = 'CUSTOMER'
  AND p.module = 'customer';
