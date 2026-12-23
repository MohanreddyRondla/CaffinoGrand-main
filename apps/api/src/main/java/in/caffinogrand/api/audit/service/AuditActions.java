package in.caffinogrand.api.audit.service;

/** Audit action names (authentication, staff, ordering and payments). */
public final class AuditActions {

    public static final String CUSTOMER_REGISTERED = "customer.registered";
    public static final String CUSTOMER_LOGIN = "customer.login";
    public static final String CUSTOMER_LOGIN_FAILED = "customer.login_failed";
    public static final String CUSTOMER_LOGOUT = "customer.logout";
    public static final String CUSTOMER_PROFILE_UPDATED = "customer.profile_updated";

    public static final String STAFF_LOGIN = "staff.login";
    public static final String STAFF_LOGIN_FAILED = "staff.login_failed";
    public static final String STAFF_ACCOUNT_LOCKED = "staff.account_locked";
    public static final String STAFF_LOGOUT = "staff.logout";
    public static final String STAFF_PASSWORD_CHANGED = "staff.password_changed";
    public static final String STAFF_PASSWORD_RESET = "staff.password_reset";
    public static final String STAFF_CREATED = "staff.created";
    public static final String STAFF_UPDATED = "staff.updated";
    public static final String STAFF_ACTIVATED = "staff.activated";
    public static final String STAFF_DEACTIVATED = "staff.deactivated";
    public static final String STAFF_UNLOCKED = "staff.unlocked";
    public static final String STAFF_ROLES_CHANGED = "staff.roles_changed";
    public static final String OWNER_BOOTSTRAPPED = "staff.owner_bootstrapped";

    public static final String ORDER_PLACED = "order.placed";
    public static final String ORDER_CANCELLED = "order.cancelled";
    public static final String ORDER_ACCEPTED = "order.accepted";
    public static final String ORDER_PREPARING = "order.preparing";
    public static final String ORDER_READY = "order.ready";
    public static final String ORDER_REJECTED = "order.rejected";
    public static final String ORDER_HANDED_OVER = "order.handed_over";
    public static final String ORDER_HANDOVER_FAILED = "order.handover_failed";
    public static final String ORDER_CUSTOMER_ARRIVED = "order.customer_arrived";
    public static final String PAYMENT_COUNTER_COLLECTED = "payment.counter_collected";
    public static final String PAYMENT_ONLINE_STARTED = "payment.online_started";
    public static final String PAYMENT_CAPTURED = "payment.captured";
    public static final String PAYMENT_FAILED = "payment.failed";
    public static final String PAYMENT_AMOUNT_MISMATCH = "payment.amount_mismatch";
    public static final String PAYMENT_SIGNATURE_REJECTED = "payment.signature_rejected";
    public static final String PAYMENT_WEBHOOK_REJECTED = "payment.webhook_rejected";
    public static final String PAYMENT_RECEIVED_ON_CLOSED = "payment.received_on_closed_booking";
    public static final String PAYMENT_STALE_CHECKOUT = "payment.stale_checkout_paid";
    public static final String PAYMENT_REFUND_REQUESTED = "payment.refund_requested";
    public static final String PAYMENT_REFUND_PROCESSED = "payment.refund_processed";
    public static final String PAYMENT_REFUND_FAILED = "payment.refund_failed";
    public static final String PAYMENT_RECHECKED = "payment.rechecked";
    public static final String PAYMENT_RECONCILED = "payment.reconciliation_run";
    public static final String ORDER_PAYMENT_EXPIRED = "order.payment_expired";
    public static final String ORDERING_PAUSED = "ordering.paused";
    public static final String ORDERING_RESUMED = "ordering.resumed";
    public static final String TABLE_BOOKING_CREATED = "table_booking.created";
    public static final String TABLE_BOOKING_APPROVED = "table_booking.approved";
    public static final String TABLE_BOOKING_DECLINED = "table_booking.declined";
    public static final String TABLE_BOOKING_SEATED = "table_booking.seated";
    public static final String TABLE_BOOKING_COMPLETED = "table_booking.completed";
    public static final String TABLE_BOOKING_NO_SHOW = "table_booking.no_show";
    public static final String TABLE_BOOKING_CANCELLED = "table_booking.cancelled";
    public static final String TABLE_BOOKING_SETTINGS_UPDATED = "table_booking.settings_updated";
    public static final String TABLE_BOOKING_HOURS_UPDATED = "table_booking.hours_updated";
    public static final String RESTAURANT_TABLE_SAVED = "restaurant_table.saved";
    public static final String RESTAURANT_TABLE_DELETED = "restaurant_table.deleted";
    public static final String HALL_ENQUIRY_CREATED = "party_hall.enquiry_created";
    public static final String HALL_ENQUIRY_WITHDRAWN = "party_hall.enquiry_withdrawn";
    public static final String HALL_NOTE_UPDATED = "party_hall.note_updated";
    public static final String HALL_QUOTED = "party_hall.quoted";
    public static final String HALL_HELD = "party_hall.held";
    public static final String HALL_HOLD_RELEASED = "party_hall.hold_released";
    public static final String HALL_HOLD_EXPIRED = "party_hall.hold_expired";
    public static final String HALL_CONFIRMED = "party_hall.confirmed";
    public static final String HALL_LOST = "party_hall.lost";
    public static final String HALL_CANCELLED = "party_hall.cancelled";
    public static final String HALL_COMPLETED = "party_hall.completed";
    public static final String HALL_PAYMENT_RECORDED = "party_hall.payment_recorded";
    public static final String HALL_PAYMENT_VOIDED = "party_hall.payment_voided";
    public static final String HALL_SETUP_UPDATED = "party_hall.setup_updated";

    // Phase 10: menu management, settings, exports and notifications.
    public static final String MENU_CATEGORY_CREATED = "menu.category_created";
    public static final String MENU_CATEGORY_UPDATED = "menu.category_updated";
    public static final String MENU_CATEGORY_DELETED = "menu.category_deleted";
    public static final String MENU_CATEGORIES_REORDERED = "menu.categories_reordered";
    public static final String MENU_ITEM_CREATED = "menu.item_created";
    public static final String MENU_ITEM_UPDATED = "menu.item_updated";
    public static final String MENU_ITEM_AVAILABILITY_CHANGED = "menu.item_availability_changed";
    public static final String MENU_ITEM_ARCHIVED = "menu.item_archived";
    public static final String MENU_ITEMS_REORDERED = "menu.items_reordered";
    public static final String MENU_ITEM_RESTORED = "menu.item_restored";
    public static final String SETTINGS_PROFILE_UPDATED = "settings.profile_updated";
    public static final String SETTINGS_HOURS_UPDATED = "settings.hours_updated";
    public static final String SETTINGS_ORDERING_UPDATED = "settings.ordering_updated";
    public static final String SETTINGS_PAYMENTS_UPDATED = "settings.payments_updated";
    public static final String SETTINGS_POLICIES_UPDATED = "settings.policies_updated";
    public static final String CUSTOMERS_EXPORTED = "customers.exported";
    public static final String REPORT_EXPORTED = "reports.exported";
    public static final String NOTIFICATION_PREFERENCES_UPDATED = "notifications.preferences_updated";

    // Customer notifications: the Owner's switches, announcements sent, and a customer's own preferences.
    public static final String CUSTOMER_NOTIFICATION_SETTINGS_UPDATED = "notifications.customer_settings_updated";
    public static final String CUSTOMER_ANNOUNCEMENT_SENT = "notifications.announcement_sent";
    public static final String CUSTOMER_NOTIFICATION_PREFERENCES_UPDATED = "customer.notification_preferences_updated";

    // Coupons: created, edited, switched on or off, deleted (coupons.manage).
    public static final String COUPON_CREATED = "coupon.created";
    public static final String COUPON_UPDATED = "coupon.updated";
    public static final String COUPON_STATUS_CHANGED = "coupon.status_changed";
    public static final String COUPON_DELETED = "coupon.deleted";

    private AuditActions() {
    }
}
