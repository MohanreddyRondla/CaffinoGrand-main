package in.caffinogrand.api.settings.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.bookings.service.BookingRules;
import in.caffinogrand.api.common.config.SmsProperties;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.partyhall.service.HallRules;
import in.caffinogrand.api.payments.razorpay.RazorpayProperties;
import in.caffinogrand.api.payments.service.PaymentGateway;
import in.caffinogrand.api.settings.domain.BusinessHours;
import in.caffinogrand.api.settings.domain.BusinessService;
import in.caffinogrand.api.settings.domain.PackagingChargeType;
import in.caffinogrand.api.settings.domain.RestaurantSettings;
import in.caffinogrand.api.settings.repository.BusinessHoursRepository;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.Channels;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.Charges;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.ChargesRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.HoursWindow;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.Ordering;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.OrderingRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.PartyHall;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.Payments;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.PaymentsRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.Policies;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.PoliciesRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.Profile;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.ProfileRequest;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.SettingsView;
import in.caffinogrand.api.settings.web.AdminSettingsDtos.TableBooking;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Business and system settings for staff (Phase 10): the restaurant profile, restaurant and ordering
 * hours, ordering options, tax and packaging, payment switches and policy texts. Table booking and
 * party hall keep their existing setup services; this service only summarises them.
 *
 * <ul>
 *   <li>Reading needs settings.view; every change needs settings.manage (Owner), checked on the controller.</li>
 *   <li>Empty means "not set" and is stored as NULL. Nothing is defaulted, and saving one section never
 *       touches another, so existing settings are preserved.</li>
 *   <li>Home delivery and cash on delivery cannot be switched on here: they are not part of any request.</li>
 *   <li>Payment credentials are environment-only. This service reports whether a provider is configured,
 *       never the keys, and no request can change them.</li>
 *   <li>Each save carries the version it was based on; a stale save is refused, never merged.</li>
 *   <li>Changes are audited with before and after values (texts as "set / not set", never the text).</li>
 * </ul>
 */
@Service
public class SettingsAdminService {

    /** Services whose hours are edited here. Table booking and party hall hours belong to their own setup screens. */
    public static final List<BusinessService> EDITABLE_HOURS = List.of(BusinessService.RESTAURANT, BusinessService.ORDERING);

    private final RestaurantSettingsRepository settings;
    private final BusinessHoursRepository hours;
    private final BookingRules bookingRules;
    private final HallRules hallRules;
    private final PaymentGateway gateway;
    private final RazorpayProperties razorpay;
    private final SmsProperties sms;
    private final AuditService audit;
    private final EntityManager em;

    public SettingsAdminService(RestaurantSettingsRepository settings, BusinessHoursRepository hours, BookingRules bookingRules,
                                HallRules hallRules, PaymentGateway gateway, RazorpayProperties razorpay, SmsProperties sms,
                                AuditService audit, EntityManager em) {
        this.em = em;
        this.settings = settings;
        this.hours = hours;
        this.bookingRules = bookingRules;
        this.hallRules = hallRules;
        this.gateway = gateway;
        this.razorpay = razorpay;
        this.sms = sms;
        this.audit = audit;
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public SettingsView get(AuthPrincipal staff) {
        RestaurantSettings s = row();
        BookingRules.Context booking = bookingRules.load();
        HallRules.Context hall = hallRules.load();
        boolean online = gateway.isAvailable();
        return new SettingsView(s.getVersion(), staff.hasPermission("settings.manage"), profile(s),
                windows(BusinessService.RESTAURANT), windows(BusinessService.ORDERING), ordering(s), charges(s),
                new Payments(s.isOnlinePaymentEnabled(), s.isPayAtPickupEnabled(), s.isCodEnabled(), gateway.provider(), gateway.mode(),
                        online, online && s.isOnlinePaymentEnabled(), razorpay.liveApproved()),
                new TableBooking(s.isTableBookingEnabled(), booking.open(), booking.missing().stream().map(m -> m.message).toList(),
                        s.getTableBookingDurationMinutes(), s.getMaxGuestsPerBooking(), s.getApprovalRequiredAboveGuests(),
                        s.getBookingAdvanceDays(), booking.tables().size(), booking.hours().size()),
                new PartyHall(hall.open(), hall.missing().stream().map(m -> m.message).toList(),
                        hall.hall() == null ? null : hall.hall().getName(),
                        hall.hall() == null ? null : hall.hall().getMinGuests(),
                        hall.hall() == null ? null : hall.hall().getMaxGuests(),
                        hall.packages().size(), hall.hours().size(),
                        s.getHallAdvanceType() == null ? null : s.getHallAdvanceType().name(), money(s.getHallAdvanceValue()),
                        s.getHallHoldHours()),
                // In-app notifications are built in. SMS only counts when a real provider is configured; the
                // development provider writes to the log and delivers nothing. Email and WhatsApp have no provider.
                new Channels(true, false, sms.provider().name(), false, false),
                new Policies(s.getRefundPolicy(), s.getTermsText(), s.getPrivacyPolicy()));
    }

    // ------------------------------------------------------------------ changes

    @Transactional
    public SettingsView updateProfile(AuthPrincipal staff, ProfileRequest req) {
        RestaurantSettings s = lockedRow(req.version());
        Map<String, Object> before = profileMap(s);
        s.setName(req.name().trim());
        s.setLegalName(text(req.legalName()));
        s.setGstin(text(req.gstin()));
        s.setAddressLine1(text(req.addressLine1()));
        s.setAddressLine2(text(req.addressLine2()));
        s.setCity(text(req.city()));
        s.setState(text(req.state()));
        s.setPostalCode(text(req.postalCode()));
        s.setPhoneE164(text(req.phone()));
        s.setWhatsappE164(text(req.whatsapp()));
        s.setEmail(text(req.email()));
        if ((req.latitude() == null) != (req.longitude() == null)) {
            throw new FieldValidationException(req.latitude() == null ? "latitude" : "longitude", "Enter both latitude and longitude, or neither.");
        }
        s.setLatitude(req.latitude());
        s.setLongitude(req.longitude());
        return saved(staff, s, AuditActions.SETTINGS_PROFILE_UPDATED, before, profileMap(s));
    }

    /**
     * Replaces the opening windows of one service (RESTAURANT or ORDERING). Windows on the same day
     * must not overlap; a window may run past midnight. An empty list means "no hours set".
     */
    @Transactional
    public SettingsView replaceHours(AuthPrincipal staff, BusinessService service, long version, List<HoursWindow> requested) {
        if (!EDITABLE_HOURS.contains(service)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "HOURS_NOT_EDITABLE_HERE",
                    "Table booking and party hall hours are set on their own setup screens.");
        }
        RestaurantSettings s = lockedRow(version);
        List<HoursWindow> sorted = requested.stream()
                .sorted(Comparator.comparingInt(HoursWindow::dayOfWeek).thenComparing(HoursWindow::opensAt)).toList();
        for (int i = 0; i < sorted.size(); i++) {
            HoursWindow w = sorted.get(i);
            if (!w.closesNextDay() && !w.closesAt().isAfter(w.opensAt())) {
                throw new FieldValidationException("windows[" + i + "]",
                        "Closing time must be after opening time (or mark the window as closing after midnight).");
            }
            if (w.closesNextDay() && !w.closesAt().isBefore(w.opensAt())) {
                throw new FieldValidationException("windows[" + i + "]",
                        "A window that closes after midnight must close earlier than it opens (for example 18:00 to 01:00).");
            }
            if (i > 0) {
                HoursWindow prev = sorted.get(i - 1);
                if (prev.dayOfWeek() == w.dayOfWeek() && (prev.closesNextDay() || prev.closesAt().isAfter(w.opensAt()))) {
                    throw new FieldValidationException("windows[" + i + "]", "Opening windows on the same day must not overlap.");
                }
            }
        }
        // A window that runs past midnight must not run into the next day's first window either.
        for (HoursWindow w : sorted) {
            if (!w.closesNextDay()) continue;
            int next = w.dayOfWeek() % 7 + 1;
            sorted.stream().filter(o -> o.dayOfWeek() == next).findFirst().ifPresent(first -> {
                if (first.opensAt().isBefore(w.closesAt())) {
                    throw new FieldValidationException("windows",
                            "A window that closes after midnight overlaps the next day's opening time.");
                }
            });
        }
        List<BusinessHours> existing = hours.findByServiceOrderByDayOfWeekAscOpensAtAsc(service);
        List<String> before = existing.stream().map(SettingsAdminService::label).toList();
        hours.deleteAll(existing);
        hours.flush();
        List<BusinessHours> created = new ArrayList<>();
        for (HoursWindow w : sorted) {
            BusinessHours h = new BusinessHours();
            h.setService(service);
            h.setDayOfWeek(w.dayOfWeek());
            h.setOpensAt(w.opensAt());
            h.setClosesAt(w.closesAt());
            h.setClosesNextDay(w.closesNextDay());
            created.add(h);
        }
        hours.saveAllAndFlush(created);
        // The hours live in their own table; touching the settings row moves the shared version on, so a
        // second editor working from the old screen is told to reload.
        em.lock(s, LockModeType.OPTIMISTIC_FORCE_INCREMENT);
        em.flush();
        record(staff, AuditActions.SETTINGS_HOURS_UPDATED, s,
                Map.of("service", service.name(), "windows", before),
                Map.of("service", service.name(), "windows", created.stream().map(SettingsAdminService::label).toList()));
        return get(staff);
    }

    @Transactional
    public SettingsView updateOrdering(AuthPrincipal staff, OrderingRequest req) {
        RestaurantSettings s = lockedRow(req.version());
        if (req.acceptingOrders() && !req.selfPickupEnabled() && !req.driveInEnabled()) {
            throw new FieldValidationException("selfPickupEnabled", "Keep at least one pickup method on while online ordering is on.");
        }
        if (req.acceptingOrders() && !s.isOnlinePaymentEnabled() && !s.isPayAtPickupEnabled()) {
            throw new FieldValidationException("acceptingOrders", "Switch on a payment method before accepting online orders.");
        }
        Map<String, Object> before = orderingMap(s);
        s.setAcceptingOrders(req.acceptingOrders());
        s.setSelfPickupEnabled(req.selfPickupEnabled());
        s.setDriveInEnabled(req.driveInEnabled());
        s.setDefaultPrepTimeMinutes(req.defaultPrepTimeMinutes());
        s.setPickupSlotIntervalMinutes(req.pickupSlotIntervalMinutes());
        s.setMaxScheduleDaysAhead(req.maxScheduleDaysAhead());
        s.setMinOrderAmount(amount(req.minOrderAmount()));
        return saved(staff, s, AuditActions.SETTINGS_ORDERING_UPDATED, before, orderingMap(s));
    }

    @Transactional
    public SettingsView updateCharges(AuthPrincipal staff, ChargesRequest req) {
        RestaurantSettings s = lockedRow(req.version());
        Map<String, Object> before = chargesMap(s);
        BigDecimal rate = text(req.taxRatePercent()) == null ? null : new BigDecimal(req.taxRatePercent().trim());
        if (rate != null && rate.compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new FieldValidationException("taxRatePercent", "The GST rate cannot be more than 100%.");
        }
        PackagingChargeType type = text(req.packagingChargeType()) == null ? null : PackagingChargeType.valueOf(req.packagingChargeType());
        BigDecimal value = amount(req.packagingChargeValue());
        if (type != null && type != PackagingChargeType.NONE && value == null) {
            throw new FieldValidationException("packagingChargeValue", "Enter the packaging charge amount.");
        }
        if (rate != null && req.pricesIncludeTax() == null) {
            throw new FieldValidationException("pricesIncludeTax", "Say whether menu prices already include GST.");
        }
        s.setTaxRatePercent(rate == null ? null : rate.setScale(2, java.math.RoundingMode.UNNECESSARY));
        s.setPricesIncludeTax(rate == null ? null : req.pricesIncludeTax());
        s.setPackagingChargeType(type);
        s.setPackagingChargeValue(type == null || type == PackagingChargeType.NONE ? null : value);
        return saved(staff, s, AuditActions.SETTINGS_ORDERING_UPDATED, before, chargesMap(s));
    }

    /** The two payment switches. Cash on delivery stays off (delivery is not available) and credentials are not editable. */
    @Transactional
    public SettingsView updatePayments(AuthPrincipal staff, PaymentsRequest req) {
        RestaurantSettings s = lockedRow(req.version());
        if (s.isAcceptingOrders() && !req.onlinePaymentEnabled() && !req.payAtPickupEnabled()) {
            throw new FieldValidationException("payAtPickupEnabled", "Keep at least one payment method on while online ordering is on.");
        }
        Map<String, Object> before = paymentsMap(s);
        s.setOnlinePaymentEnabled(req.onlinePaymentEnabled());
        s.setPayAtPickupEnabled(req.payAtPickupEnabled());
        return saved(staff, s, AuditActions.SETTINGS_PAYMENTS_UPDATED, before, paymentsMap(s));
    }

    @Transactional
    public SettingsView updatePolicies(AuthPrincipal staff, PoliciesRequest req) {
        RestaurantSettings s = lockedRow(req.version());
        Map<String, Object> before = policiesMap(s);
        s.setRefundPolicy(text(req.refundPolicy()));
        s.setTermsText(text(req.termsText()));
        s.setPrivacyPolicy(text(req.privacyPolicy()));
        return saved(staff, s, AuditActions.SETTINGS_POLICIES_UPDATED, before, policiesMap(s));
    }

    // ------------------------------------------------------------------ helpers

    private RestaurantSettings row() {
        return settings.findSingleton().orElseThrow(() -> ApiException.notFound("Settings"));
    }

    /** The settings row, only if the caller's copy is still current. */
    private RestaurantSettings lockedRow(long version) {
        RestaurantSettings s = row();
        if (s.getVersion() != version) {
            throw ApiException.conflict("CONCURRENT_UPDATE", "These settings were changed by someone else. Reload the page and try again.");
        }
        return s;
    }



    private SettingsView saved(AuthPrincipal staff, RestaurantSettings s, String action, Map<String, Object> before, Map<String, Object> after) {
        settings.saveAndFlush(s);
        if (!before.equals(after)) record(staff, action, s, before, after);
        return get(staff);
    }

    private void record(AuthPrincipal staff, String action, RestaurantSettings s, Map<String, ?> before, Map<String, ?> after) {
        AuditService.AuditEvent e = new AuditService.AuditEvent(action, ActorType.STAFF, staff.userId(), "restaurant_settings", s.getId(), before, after);
        AfterCommit.run(() -> audit.record(e));
    }

    private List<HoursWindow> windows(BusinessService service) {
        return hours.findByServiceOrderByDayOfWeekAscOpensAtAsc(service).stream()
                .map(h -> new HoursWindow(h.getDayOfWeek(), h.getOpensAt(), h.getClosesAt(), h.isClosesNextDay())).toList();
    }

    private static Profile profile(RestaurantSettings s) {
        return new Profile(s.getName(), s.getLegalName(), s.getGstin(), s.getAddressLine1(), s.getAddressLine2(), s.getCity(),
                s.getState(), s.getPostalCode(), s.getPhoneE164(), s.getWhatsappE164(), s.getEmail(),
                s.getLatitude() == null ? null : s.getLatitude().toPlainString(),
                s.getLongitude() == null ? null : s.getLongitude().toPlainString(), s.getTimezone(), s.getCurrency());
    }

    private static Ordering ordering(RestaurantSettings s) {
        return new Ordering(s.isAcceptingOrders(), s.isSelfPickupEnabled(), s.isDriveInEnabled(), s.isDeliveryEnabled(),
                s.getDefaultPrepTimeMinutes(), s.getPickupSlotIntervalMinutes(), s.getMaxScheduleDaysAhead(), money(s.getMinOrderAmount()));
    }

    private static Charges charges(RestaurantSettings s) {
        return new Charges(s.getTaxRatePercent() == null ? null : s.getTaxRatePercent().toPlainString(), s.getPricesIncludeTax(),
                s.getPackagingChargeType() == null ? null : s.getPackagingChargeType().name(), money(s.getPackagingChargeValue()));
    }

    private static String label(BusinessHours h) {
        return h.getDayOfWeek() + " " + h.getOpensAt() + "-" + h.getClosesAt() + (h.isClosesNextDay() ? "+1" : "");
    }

    private static String text(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static BigDecimal amount(String value) {
        return text(value) == null ? null : Money.round(new BigDecimal(value.trim()));
    }

    private static String money(BigDecimal value) {
        return value == null ? null : value.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString();
    }

    // Audit snapshots. Keys avoid words the audit guard reserves for secrets ("code", "token", …).

    private static Map<String, Object> profileMap(RestaurantSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", s.getName());
        m.put("legalName", s.getLegalName());
        m.put("gstin", s.getGstin());
        m.put("addressLine1", s.getAddressLine1());
        m.put("addressLine2", s.getAddressLine2());
        m.put("city", s.getCity());
        m.put("state", s.getState());
        m.put("pin", s.getPostalCode());
        m.put("phone", s.getPhoneE164());
        m.put("whatsapp", s.getWhatsappE164());
        m.put("email", s.getEmail());
        m.put("latitude", s.getLatitude() == null ? null : s.getLatitude().toPlainString());
        m.put("longitude", s.getLongitude() == null ? null : s.getLongitude().toPlainString());
        return m;
    }

    private static Map<String, Object> orderingMap(RestaurantSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("acceptingOrders", s.isAcceptingOrders());
        m.put("selfPickup", s.isSelfPickupEnabled());
        m.put("driveIn", s.isDriveInEnabled());
        m.put("defaultPrepTimeMinutes", s.getDefaultPrepTimeMinutes());
        m.put("pickupSlotIntervalMinutes", s.getPickupSlotIntervalMinutes());
        m.put("maxScheduleDaysAhead", s.getMaxScheduleDaysAhead());
        m.put("minOrderAmount", money(s.getMinOrderAmount()));
        return m;
    }

    private static Map<String, Object> chargesMap(RestaurantSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("taxRatePercent", s.getTaxRatePercent() == null ? null : s.getTaxRatePercent().toPlainString());
        m.put("pricesIncludeTax", s.getPricesIncludeTax());
        m.put("packagingChargeType", s.getPackagingChargeType() == null ? null : s.getPackagingChargeType().name());
        m.put("packagingChargeValue", money(s.getPackagingChargeValue()));
        return m;
    }

    private static Map<String, Object> paymentsMap(RestaurantSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("onlinePayment", s.isOnlinePaymentEnabled());
        m.put("payAtPickup", s.isPayAtPickupEnabled());
        return m;
    }

    private static Map<String, Object> policiesMap(RestaurantSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("refundPolicySet", s.getRefundPolicy() != null);
        m.put("refundPolicyLength", s.getRefundPolicy() == null ? 0 : s.getRefundPolicy().length());
        m.put("termsSet", s.getTermsText() != null);
        m.put("termsLength", s.getTermsText() == null ? 0 : s.getTermsText().length());
        m.put("privacyPolicySet", s.getPrivacyPolicy() != null);
        m.put("privacyPolicyLength", s.getPrivacyPolicy() == null ? 0 : s.getPrivacyPolicy().length());
        return m;
    }
}
