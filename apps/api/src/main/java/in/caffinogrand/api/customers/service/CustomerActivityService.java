package in.caffinogrand.api.customers.service;

import in.caffinogrand.api.bookings.domain.TableBooking;
import in.caffinogrand.api.bookings.repository.TableBookingRepository;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.customers.domain.CustomerAddress;
import in.caffinogrand.api.customers.domain.CustomerNotificationPreference;
import in.caffinogrand.api.customers.repository.CustomerAddressRepository;
import in.caffinogrand.api.customers.repository.CustomerNotificationPreferenceRepository;
import in.caffinogrand.api.customers.repository.CustomerRepository;
import in.caffinogrand.api.customers.web.CustomerDtos.*;
import in.caffinogrand.api.notifications.domain.NotificationCategory;
import in.caffinogrand.api.notifications.domain.NotificationChannel;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.repository.OrderRepository;
import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

/**
 * The logged-in customer's history and preferences. Every query is scoped by the customer id from
 * the session, so one customer can never read another's data.
 */
@Service
public class CustomerActivityService {

    static final List<NotificationChannel> PREF_CHANNELS = List.of(NotificationChannel.WHATSAPP, NotificationChannel.SMS, NotificationChannel.EMAIL);
    static final List<NotificationCategory> PREF_CATEGORIES = List.of(NotificationCategory.ORDER_UPDATES, NotificationCategory.BOOKING_UPDATES, NotificationCategory.MARKETING);

    private final OrderRepository orders;
    private final TableBookingRepository tableBookings;
    private final PartyHallBookingRepository hallBookings;
    private final CustomerRepository customers;
    private final CustomerAddressRepository addresses;
    private final CustomerNotificationPreferenceRepository prefs;

    public CustomerActivityService(OrderRepository orders, TableBookingRepository tableBookings, PartyHallBookingRepository hallBookings,
                                   CustomerRepository customers, CustomerAddressRepository addresses,
                                   CustomerNotificationPreferenceRepository prefs) {
        this.orders = orders;
        this.tableBookings = tableBookings;
        this.hallBookings = hallBookings;
        this.customers = customers;
        this.addresses = addresses;
        this.prefs = prefs;
    }

    @Transactional(readOnly = true)
    public List<OrderSummary> orders(AuthPrincipal me) {
        return orders.findByCustomerIdOrderByCreatedAtDesc(me.profileId()).stream().map(CustomerActivityService::summary).toList();
    }

    private static OrderSummary summary(Order o) {
        List<String> preview = o.getItems().stream().limit(3).map(i -> i.getQuantity() + "× " + i.getItemName()).toList();
        int count = o.getItems().stream().mapToInt(i -> i.getQuantity()).sum();
        Instant placed = o.getPlacedAt() != null ? o.getPlacedAt() : o.getCreatedAt();
        return new OrderSummary(o.getOrderNumber(), o.getStatus().name(), o.getPaymentStatus().name(), o.getPaymentMethod().name(),
                o.getFulfilmentType().name(), money(o.getTotalAmount()), o.getCurrency(), count, preview, placed, o.getScheduledFor());
    }

    @Transactional(readOnly = true)
    public BookingHistory bookings(AuthPrincipal me) {
        List<TableBookingSummary> tables = tableBookings.findByCustomerIdOrderByStartsAtDesc(me.profileId()).stream()
                .map(CustomerActivityService::table).toList();
        List<HallEnquirySummary> hall = hallBookings.findByCustomerIdOrderByEventDateDesc(me.profileId()).stream()
                .map(CustomerActivityService::hall).toList();
        return new BookingHistory(tables, hall);
    }

    private static TableBookingSummary table(TableBooking b) {
        return new TableBookingSummary(b.getBookingNumber(), b.getStatus().name(), b.getStartsAt(), b.getPartySize(),
                b.getSeatingPreference(), b.getOccasion());
    }

    private static HallEnquirySummary hall(PartyHallBooking b) {
        return new HallEnquirySummary(b.getEnquiryNumber(), b.getStatus().name(), b.getEventType().name(), b.getEventDate(),
                b.getSlotLabel(), b.getGuestCount(), money(b.getQuotedAmount()), money(b.getAdvancePaidAmount()), b.getCurrency());
    }

    /** All channel × category combinations. Missing rows show the default: updates on, marketing off (needs consent). */
    @Transactional(readOnly = true)
    public List<NotificationPreferenceDto> preferences(AuthPrincipal me) {
        Map<String, Boolean> stored = new HashMap<>();
        prefs.findByCustomerId(me.profileId()).forEach(p -> stored.put(p.getChannel() + ":" + p.getCategory(), p.isEnabled()));
        List<NotificationPreferenceDto> out = new ArrayList<>();
        for (NotificationCategory cat : PREF_CATEGORIES) {
            for (NotificationChannel ch : PREF_CHANNELS) {
                boolean def = cat != NotificationCategory.MARKETING;
                out.add(new NotificationPreferenceDto(ch.name(), cat.name(), stored.getOrDefault(ch + ":" + cat, def)));
            }
        }
        return out;
    }

    @Transactional
    public List<NotificationPreferenceDto> updatePreferences(AuthPrincipal me, List<NotificationPreferenceDto> changes) {
        Customer customer = customers.findById(me.profileId()).orElseThrow(() -> ApiException.notFound("Customer"));
        Map<String, CustomerNotificationPreference> existing = new HashMap<>();
        prefs.findByCustomerId(me.profileId()).forEach(p -> existing.put(p.getChannel() + ":" + p.getCategory(), p));
        for (NotificationPreferenceDto c : changes) {
            NotificationChannel ch = parse(NotificationChannel.class, c.channel());
            NotificationCategory cat = parse(NotificationCategory.class, c.category());
            if (!PREF_CHANNELS.contains(ch) || !PREF_CATEGORIES.contains(cat)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PREFERENCE", "Unknown notification preference.");
            }
            CustomerNotificationPreference p = existing.get(ch + ":" + cat);
            if (p == null) {
                p = new CustomerNotificationPreference(customer, ch, cat, c.enabled());
                prefs.save(p);
                existing.put(ch + ":" + cat, p);
            } else if (p.isEnabled() != c.enabled()) {
                p.setEnabled(c.enabled());
                p.setConsentUpdatedAt(Instant.now());
            }
        }
        prefs.flush();
        return preferences(me);
    }

    @Transactional
    public AddressResponse makeDefault(AuthPrincipal me, UUID addressId) {
        CustomerAddress target = addresses.findByIdAndCustomerId(addressId, me.profileId())
                .orElseThrow(() -> ApiException.notFound("Address"));
        addresses.findByCustomerId(me.profileId()).forEach(a -> a.setDefaultAddress(false));
        addresses.flush();
        target.setDefaultAddress(true);
        return new AddressResponse(target.getId(), target.getLabel(), target.getLine1(), target.getLine2(), target.getLandmark(),
                target.getCity(), target.getState(), target.getPostalCode(), true);
    }

    private static <E extends Enum<E>> E parse(Class<E> type, String value) {
        try {
            return Enum.valueOf(type, value == null ? "" : value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PREFERENCE", "Unknown notification preference.");
        }
    }

    private static String money(BigDecimal amount) {
        return amount == null ? null : amount.setScale(2, java.math.RoundingMode.UNNECESSARY).toPlainString();
    }
}
