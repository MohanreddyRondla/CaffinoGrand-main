package in.caffinogrand.api.customers.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.notifications.domain.NotificationCategory;
import in.caffinogrand.api.notifications.domain.NotificationChannel;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * Opt-in / opt-out per channel and category. Allowed channels: SMS, WHATSAPP, EMAIL.
 * Allowed categories: ORDER_UPDATES, BOOKING_UPDATES, MARKETING (checked in the database).
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "customer_notification_preferences")
public class CustomerNotificationPreference extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "customer_id", nullable = false, updatable = false)
    private Customer customer;

    @Enumerated(EnumType.STRING)
    @Column(name = "channel", nullable = false, length = 20)
    private NotificationChannel channel;

    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 30)
    private NotificationCategory category;

    @Column(name = "enabled", nullable = false)
    private boolean enabled;

    @Column(name = "consent_updated_at", nullable = false)
    private Instant consentUpdatedAt = Instant.now();

    public CustomerNotificationPreference(Customer customer, NotificationChannel channel,
                                          NotificationCategory category, boolean enabled) {
        this.customer = customer;
        this.channel = channel;
        this.category = category;
        this.enabled = enabled;
    }
}
