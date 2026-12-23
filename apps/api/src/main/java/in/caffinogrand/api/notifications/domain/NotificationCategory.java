package in.caffinogrand.api.notifications.domain;

/**
 * AUTH (OTP) and STAFF_ALERT messages are transactional and are not covered by customer opt-out
 * preferences, which only allow ORDER_UPDATES, BOOKING_UPDATES and MARKETING.
 */
public enum NotificationCategory { AUTH, ORDER_UPDATES, BOOKING_UPDATES, MARKETING, STAFF_ALERT }
