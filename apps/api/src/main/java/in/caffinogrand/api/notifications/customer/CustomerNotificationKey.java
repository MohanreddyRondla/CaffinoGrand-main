package in.caffinogrand.api.notifications.customer;

/**
 * The switches a customer has under My Account, Settings. Each notification belongs to exactly one.
 *
 * <p>Order, booking and party hall updates are on until the customer switches them off. Every
 * promotional kind is off until the customer switches it on: that switch is the consent, and a
 * promotional notification is never created without it.
 *
 * <p>{@code sent = false} marks a kind the restaurant does not send yet (there is no booking reminder
 * job). It is still listed, as "not available yet", so the page never promises a message that will not come.
 */
public enum CustomerNotificationKey {
    ORDER_CONFIRMATION(CustomerNotificationTopic.ORDERS, true, true),
    ORDER_PREPARATION(CustomerNotificationTopic.ORDERS, true, true),
    ORDER_READY(CustomerNotificationTopic.ORDERS, true, true),
    ORDER_CANCELLATION_REFUND(CustomerNotificationTopic.ORDERS, true, true),
    BOOKING_CONFIRMATION(CustomerNotificationTopic.TABLE_BOOKINGS, true, true),
    BOOKING_REMINDERS(CustomerNotificationTopic.TABLE_BOOKINGS, true, false),
    BOOKING_CHANGES(CustomerNotificationTopic.TABLE_BOOKINGS, true, true),
    HALL_ENQUIRY(CustomerNotificationTopic.PARTY_HALL, true, true),
    HALL_QUOTATION(CustomerNotificationTopic.PARTY_HALL, true, true),
    HALL_CONFIRMATION(CustomerNotificationTopic.PARTY_HALL, true, true),
    OFFERS(CustomerNotificationTopic.OFFERS, false, true),
    NEW_DISHES(CustomerNotificationTopic.OFFERS, false, true),
    SEASONAL(CustomerNotificationTopic.OFFERS, false, true),
    ANNOUNCEMENTS(CustomerNotificationTopic.OFFERS, false, true);

    private final CustomerNotificationTopic topic;
    private final boolean onByDefault;
    private final boolean sent;

    CustomerNotificationKey(CustomerNotificationTopic topic, boolean onByDefault, boolean sent) {
        this.topic = topic;
        this.onByDefault = onByDefault;
        this.sent = sent;
    }

    public CustomerNotificationTopic topic() {
        return topic;
    }

    public boolean onByDefault() {
        return onByDefault;
    }

    public boolean sent() {
        return sent;
    }

    public boolean promotional() {
        return topic == CustomerNotificationTopic.OFFERS;
    }
}