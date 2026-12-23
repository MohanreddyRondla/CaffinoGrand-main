package in.caffinogrand.api.notifications.customer;

/**
 * What a customer notification is about. The Owner can switch a whole topic off
 * (Admin, Settings, Notifications); a topic that is off creates no customer notifications.
 */
public enum CustomerNotificationTopic {
    ORDERS("ORDER_UPDATES"),
    TABLE_BOOKINGS("BOOKING_UPDATES"),
    PARTY_HALL("BOOKING_UPDATES"),
    /** Promotional: sent only to customers who opted in to that kind of message. */
    OFFERS("MARKETING");

    private final String category;

    CustomerNotificationTopic(String category) {
        this.category = category;
    }

    /** The notifications.category value stored for this topic. */
    public String category() {
        return category;
    }
}