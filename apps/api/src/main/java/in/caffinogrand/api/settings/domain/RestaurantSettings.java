package in.caffinogrand.api.settings.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

/**
 * Single-row restaurant configuration (the database allows exactly one row, seeded in V10).
 * Every nullable field means "not supplied by the owner yet". Services must treat null as
 * "not configured" and never substitute an invented value.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "restaurant_settings")
public class RestaurantSettings extends BaseEntity {

    @Column(name = "singleton", nullable = false, insertable = false, updatable = false)
    private boolean singleton = true;

    // ---- restaurant details
    @Column(name = "name", nullable = false, length = 120)
    private String name;
    @Column(name = "legal_name", length = 200)
    private String legalName;
    @Column(name = "gstin", length = 15)
    private String gstin;
    @Column(name = "address_line1", length = 200)
    private String addressLine1;
    @Column(name = "address_line2", length = 200)
    private String addressLine2;
    @Column(name = "city", length = 80)
    private String city;
    @Column(name = "state", length = 80)
    private String state;
    @Column(name = "postal_code", length = 10)
    private String postalCode;
    @Column(name = "country_code", nullable = false, length = 2)
    private String countryCode = "IN";
    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;
    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;
    @Column(name = "phone_e164", length = 16)
    private String phoneE164;
    @Column(name = "whatsapp_e164", length = 16)
    private String whatsappE164;
    @Column(name = "email", columnDefinition = "citext")
    private String email;
    @Column(name = "timezone", nullable = false, length = 50)
    private String timezone = "Asia/Kolkata";
    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    // ---- ordering and pickup
    @Column(name = "accepting_orders", nullable = false)
    private boolean acceptingOrders;
    @Column(name = "self_pickup_enabled", nullable = false)
    private boolean selfPickupEnabled = true;
    @Column(name = "drive_in_enabled", nullable = false)
    private boolean driveInEnabled = true;
    @Column(name = "delivery_enabled", nullable = false)
    private boolean deliveryEnabled;
    @Column(name = "online_payment_enabled", nullable = false)
    private boolean onlinePaymentEnabled = true;
    @Column(name = "pay_at_pickup_enabled", nullable = false)
    private boolean payAtPickupEnabled = true;
    @Column(name = "cod_enabled", nullable = false)
    private boolean codEnabled;
    @Column(name = "default_prep_time_minutes")
    private Integer defaultPrepTimeMinutes;
    @Column(name = "pickup_slot_interval_minutes")
    private Integer pickupSlotIntervalMinutes;
    @Column(name = "max_schedule_days_ahead")
    private Integer maxScheduleDaysAhead;
    @Column(name = "min_order_amount", precision = 12, scale = 2)
    private BigDecimal minOrderAmount;

    // ---- tax and charges
    @Column(name = "tax_rate_percent", precision = 5, scale = 2)
    private BigDecimal taxRatePercent;
    @Column(name = "prices_include_tax")
    private Boolean pricesIncludeTax;
    @Enumerated(EnumType.STRING)
    @Column(name = "packaging_charge_type", length = 20)
    private PackagingChargeType packagingChargeType;
    @Column(name = "packaging_charge_value", precision = 12, scale = 2)
    private BigDecimal packagingChargeValue;

    // ---- table booking
    @Column(name = "table_booking_enabled", nullable = false)
    private boolean tableBookingEnabled = true;
    @Column(name = "table_booking_duration_minutes")
    private Integer tableBookingDurationMinutes;
    @Column(name = "table_turnover_buffer_minutes")
    private Integer tableTurnoverBufferMinutes;
    @Column(name = "booking_grace_period_minutes")
    private Integer bookingGracePeriodMinutes;
    @Column(name = "booking_advance_days")
    private Integer bookingAdvanceDays;
    @Column(name = "max_guests_per_booking")
    private Integer maxGuestsPerBooking;
    @Column(name = "approval_required_above_guests")
    private Integer approvalRequiredAboveGuests;
    @Column(name = "table_cancellation_cutoff_minutes")
    private Integer tableCancellationCutoffMinutes;
    @Column(name = "table_cancellation_policy", columnDefinition = "text")
    private String tableCancellationPolicy;

    // ---- party hall
    @Enumerated(EnumType.STRING)
    @Column(name = "hall_advance_type", length = 20)
    private AdvanceType hallAdvanceType;
    @Column(name = "hall_advance_value", precision = 12, scale = 2)
    private BigDecimal hallAdvanceValue;
    @Column(name = "hall_min_notice_days")
    private Integer hallMinNoticeDays;
    @Column(name = "hall_cancellation_policy", columnDefinition = "text")
    private String hallCancellationPolicy;
    /** Hours a date hold lasts after the customer accepts a quotation; null = holds unavailable. */
    @Column(name = "hall_hold_hours")
    private Integer hallHoldHours;

    // ---- policies
    @Column(name = "refund_policy", columnDefinition = "text")
    private String refundPolicy;
    @Column(name = "terms_text", columnDefinition = "text")
    private String termsText;
    @Column(name = "privacy_policy", columnDefinition = "text")
    private String privacyPolicy;
}
