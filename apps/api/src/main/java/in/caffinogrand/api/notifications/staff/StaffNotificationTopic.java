package in.caffinogrand.api.notifications.staff;

/**
 * What a staff notification is about, and the permission a staff member must hold to receive it.
 * A topic is delivered only to staff who can already open the screen behind it, so a notification
 * never tells someone about data they are not allowed to see (Kitchen staff: orders only).
 */
public enum StaffNotificationTopic {

    ORDERS("orders.view"),
    PAYMENTS("payments.view"),
    TABLE_BOOKINGS("table_bookings.view"),
    PARTY_HALL("party_hall.view"),
    /** Reconciliation issues and configuration problems: the Owner (settings.manage). */
    SYSTEM("settings.manage");

    private final String permission;

    StaffNotificationTopic(String permission) {
        this.permission = permission;
    }

    public String permission() {
        return permission;
    }
}
