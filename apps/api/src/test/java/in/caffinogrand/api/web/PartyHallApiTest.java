package in.caffinogrand.api.web;

import in.caffinogrand.api.partyhall.domain.PartyHallBooking;
import in.caffinogrand.api.partyhall.repository.PartyHallBookingRepository;
import in.caffinogrand.api.partyhall.service.HallStaffService;
import in.caffinogrand.api.partyhall.service.HoldExpiryJob;
import in.caffinogrand.api.payments.domain.PaymentEventSource;
import in.caffinogrand.api.payments.service.PaymentEventProcessor;
import in.caffinogrand.api.payments.service.VerifiedPaymentEvent;
import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Phase 8 party hall enquiries through the real HTTP stack with PostgreSQL and Redis: readiness,
 * OTP-only submission, validation, duplicates, rate limits, ownership, the staff pipeline, date
 * holds with expiry and automatic release, the advance rule, manual payments, concurrency,
 * permissions, owner-only setup, and the Phase 9 payment preparation.
 */
class PartyHallApiTest extends WebIntegrationTest {

    static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    static final String MINE = "/api/v1/customers/me/party-hall/enquiries";
    static final String ADMIN = "/api/v1/admin/party-hall";

    @Autowired
    HallStaffService staffService;
    @Autowired
    PaymentEventProcessor paymentEvents;
    @Autowired
    PartyHallBookingRepository bookingRepository;

    @AfterEach
    void cleanHall() {
        jdbc.execute("TRUNCATE payment_transactions, payments, booking_payments, party_hall_bookings, party_hall_packages, business_hours CASCADE");
        jdbc.update("update party_halls set description = null, min_guests = null, max_guests = null, base_price = null, price_per_person = null, active = true");
        jdbc.update("""
                update restaurant_settings set hall_advance_type = null, hall_advance_value = null, hall_min_notice_days = null,
                       hall_hold_hours = null, hall_cancellation_policy = null""");
    }

    // ------------------------------------------------------------------ fixtures

    UUID silver;

    /** Opens enquiries: 20–100 guests, lunch 12–16 and dinner 19–23 daily, 48 h holds, 25 % advance, one package. */
    private void configure() {
        jdbc.update("update party_halls set min_guests = 20, max_guests = 100");
        for (int d = 1; d <= 7; d++) {
            jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('PARTY_HALL', ?, '12:00', '16:00')", d);
            jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('PARTY_HALL', ?, '19:00', '23:00')", d);
        }
        jdbc.update("update restaurant_settings set hall_hold_hours = 48, hall_advance_type = 'PERCENT', hall_advance_value = 25");
        silver = jdbc.queryForObject("""
                insert into party_hall_packages (party_hall_id, name, inclusions, price_per_person, min_guests, sort_order)
                select id, 'Test Silver', 'Welcome drink' || chr(10) || 'Buffet', 500.00, 30, 1 from party_halls returning id""", UUID.class);
        jdbc.update("""
                insert into party_hall_packages (party_hall_id, name, price_per_person, active, sort_order)
                select id, 'Test Hidden', 900.00, false, 2 from party_halls""");
    }

    private static LocalDate eventDay() {
        return LocalDate.now(IST).plusDays(10);
    }

    private static Instant dinner() {
        return eventDay().atTime(LocalTime.of(19, 0)).atZone(IST).toInstant();
    }

    private String enquiry(Instant start, int guests, UUID pkg, String extra) {
        return "{\"eventType\":\"BIRTHDAY\",\"startsAt\":\"" + start + "\",\"guestCount\":" + guests
                + (pkg == null ? "" : ",\"packageId\":\"" + pkg + "\"") + ",\"contactName\":\"Asha Rao\"" + extra + "}";
    }

    private static long number(ApiClient.Response r) {
        return ((Number) r.json("$.data.enquiryNumber")).longValue();
    }

    private long submit(String phone, int guests) {
        var r = loggedInCustomer(phone).post(MINE, enquiry(dinner(), guests, null, ""));
        assertThat(r.status()).as(r.body()).isEqualTo(201);
        return number(r);
    }

    private ApiClient owner() {
        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        return loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
    }

    private ApiClient manager() {
        createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        return loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
    }

    private ApiClient relogManager() {
        return loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
    }

    private static String quote(String total, String advance) {
        return "{\"quotedAmount\":" + total + ",\"advanceRequiredAmount\":" + advance + ",\"note\":\"Includes decor\"}";
    }

    private static String cash(String amount) {
        return "{\"kind\":\"ADVANCE\",\"method\":\"CASH\",\"amount\":" + amount + "}";
    }

    private String status(long n) {
        return jdbc.queryForObject("select status from party_hall_bookings where enquiry_number = ?", String.class, n);
    }

    // ------------------------------------------------------------------ readiness

    @Nested
    class Readiness {

        @Test
        void nothingIsPublishedAndNoEnquiryAcceptedUntilCapacityAndSlotsExist() {
            var info = client().get("/api/v1/public/party-hall");
            assertThat(info.<Boolean>json("$.data.open")).isFalse();
            assertThat(info.<Object>json("$.data.maxGuests")).isNull();
            assertThat(info.<List<?>>json("$.data.packages")).isEmpty();
            assertThat(client().get("/api/v1/public/party-hall/availability?date=" + eventDay()).errorCode()).isEqualTo("PARTY_HALL_UNAVAILABLE");
            assertThat(loggedInCustomer("9876543210").post(MINE, enquiry(dinner(), 40, null, "")).errorCode()).isEqualTo("PARTY_HALL_UNAVAILABLE");
            var list = manager().get(ADMIN + "/enquiries");
            assertThat(list.<List<String>>json("$.data.missing[*].code")).containsExactly("CAPACITY", "SLOTS");
            // Capacity alone is not enough.
            jdbc.update("update party_halls set max_guests = 100");
            assertThat(client().get("/api/v1/public/party-hall").<Boolean>json("$.data.open")).isFalse();
        }

        @Test
        void configuredValuesArePublishedAndInactivePackagesHidden() {
            configure();
            var info = client().get("/api/v1/public/party-hall");
            assertThat(info.<Boolean>json("$.data.open")).isTrue();
            assertThat(info.<Integer>json("$.data.maxGuests")).isEqualTo(100);
            assertThat(info.<List<String>>json("$.data.packages[*].name")).containsExactly("Test Silver");
            assertThat(info.<List<String>>json("$.data.packages[0].inclusions")).containsExactly("Welcome drink", "Buffet");
            assertThat(info.<String>json("$.data.packages[0].pricePerPerson")).isEqualTo("500.00");
            assertThat(info.<List<?>>json("$.data.slots")).hasSize(14);
            assertThat(info.<Object>json("$.data.cancellationPolicy")).isNull();
            var slots = client().get("/api/v1/public/party-hall/availability?date=" + eventDay());
            assertThat(slots.<List<Boolean>>json("$.data.slots[*].available")).containsExactly(true, true);
        }
    }

    // ------------------------------------------------------------------ submission

    @Nested
    class Submission {

        @Test
        void onlyOtpVerifiedCustomersCanSubmitAndTheVerifiedPhoneIsUsed() {
            configure();
            assertThat(client().post(MINE, enquiry(dinner(), 40, null, "")).status()).isEqualTo(401);
            assertThat(manager().post(MINE, enquiry(dinner(), 40, null, "")).status()).isEqualTo(403);
            var r = loggedInCustomer("9876543210").post(MINE, enquiry(dinner(), 40, silver, ",\"contactEmail\":\"Asha@Example.com\",\"budgetPerPerson\":450"));
            assertThat(r.status()).as(r.body()).isEqualTo(201);
            assertThat(r.<String>json("$.data.status")).isEqualTo("REQUESTED");
            assertThat(r.<String>json("$.data.contactPhone")).isEqualTo("+919876543210");
            assertThat(r.<String>json("$.data.contactEmail")).isEqualTo("asha@example.com");
            assertThat(r.<String>json("$.data.estimate")).isEqualTo("20000.00"); // 500 × 40, an estimate only
            assertThat(r.<Object>json("$.data.quotation")).isNull();
            assertThat(auditRows("party_hall.enquiry_created")).hasSize(1);
        }

        @Test
        void duplicateSubmissionsReturnTheSameEnquiryAndConflictingOnesAreRefused() {
            configure();
            var c = loggedInCustomer("9876543210");
            long first = number(c.post(MINE, enquiry(dinner(), 40, null, "")));
            var again = c.post(MINE, enquiry(dinner(), 40, null, ""));
            assertThat(again.status()).isEqualTo(200);
            assertThat(number(again)).isEqualTo(first);
            assertThat(c.post(MINE, enquiry(dinner(), 60, null, "")).errorCode()).isEqualTo("DUPLICATE_ENQUIRY");
            var parallel = List.of(1, 2, 3, 4).stream()
                    .map(i -> CompletableFuture.supplyAsync(() -> c.post(MINE, enquiry(dinner().minus(Duration.ofHours(7)), 50, null, "")))).toList()
                    .stream().map(CompletableFuture::join).toList();
            assertThat(parallel).allSatisfy(r -> assertThat(r.status()).isIn(200, 201));
            assertThat(parallel).filteredOn(r -> r.status() == 201).hasSize(1);
            assertThat(jdbc.queryForObject("select count(*) from party_hall_bookings", Long.class)).isEqualTo(2);
        }

        @Test
        void everyRuleIsCheckedOnTheServer() {
            configure();
            var c = loggedInCustomer("9876543210");
            Instant offSlot = dinner().plus(Duration.ofHours(1));
            assertThat(c.post(MINE, enquiry(offSlot, 40, null, "")).<String>json("$.error.fields[0].field")).isEqualTo("startsAt");
            assertThat(c.post(MINE, enquiry(dinner(), 101, null, "")).<String>json("$.error.fields[0].field")).isEqualTo("guestCount");
            assertThat(c.post(MINE, enquiry(dinner(), 10, null, "")).<String>json("$.error.fields[0].field")).isEqualTo("guestCount");
            assertThat(c.post(MINE, enquiry(dinner(), 25, silver, "")).<String>json("$.error.fields[0].field")).isEqualTo("guestCount"); // package min 30
            assertThat(c.post(MINE, enquiry(dinner(), 40, UUID.randomUUID(), "")).<String>json("$.error.fields[0].field")).isEqualTo("packageId");
            assertThat(c.post(MINE, enquiry(dinner(), 40, null, ",\"contactEmail\":\"not-an-email\"")).<String>json("$.error.fields[0].field")).isEqualTo("contactEmail");
            assertThat(c.post(MINE, enquiry(dinner(), 40, null, "").replace("Asha Rao", "<b>x</b>")).<String>json("$.error.fields[0].field")).isEqualTo("contactName");
            jdbc.update("update restaurant_settings set hall_min_notice_days = 30");
            assertThat(c.post(MINE, enquiry(dinner(), 40, null, "")).<String>json("$.error.fields[0].field")).isEqualTo("eventDate");
            assertThat(jdbc.queryForObject("select count(*) from party_hall_bookings", Long.class)).isZero();
        }

        @Test
        void submissionsAreRateLimited() {
            configure();
            var c = loggedInCustomer("9876543210");
            for (int i = 0; i < 10; i++) {
                var r = c.post(MINE, enquiry(eventDay().plusDays(i).atTime(12, 0).atZone(IST).toInstant(), 40, null, ""));
                assertThat(r.status()).as(r.body()).isEqualTo(201);
            }
            assertThat(c.post(MINE, enquiry(eventDay().plusDays(11).atTime(12, 0).atZone(IST).toInstant(), 40, null, "")).status()).isEqualTo(429);
        }

        @Test
        void customersSeeOnlyTheirOwnEnquiriesAndCanWithdrawUntilMoneyIsReceived() {
            configure();
            var c = loggedInCustomer("9876543210");
            long n = number(c.post(MINE, enquiry(dinner(), 40, null, "")));
            assertThat(loggedInCustomer("9876543211").get(MINE + "/" + n).status()).isEqualTo(404);
            assertThat(c.get(MINE + "/" + n).<Boolean>json("$.data.canWithdraw")).isTrue();

            var m = manager();
            m.post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000"));
            m.post(ADMIN + "/enquiries/" + n + "/payments", cash("5000"));
            assertThat(c.get(MINE + "/" + n).<Boolean>json("$.data.canWithdraw")).isFalse();
            assertThat(c.post(MINE + "/" + n + "/withdraw", "{}").errorCode()).isEqualTo("PAYMENT_RECEIVED");

            long other = number(c.post(MINE, enquiry(dinner().minus(Duration.ofHours(7)), 40, null, "")));
            var w = c.post(MINE + "/" + other + "/withdraw", "{}");
            assertThat(w.<String>json("$.data.status")).isEqualTo("CANCELLED");
        }
    }

    // ------------------------------------------------------------------ pipeline

    @Nested
    class Pipeline {

        @Test
        void kitchenStaffAreRefusedAndOnlyOwnersChangeSetup() {
            configure();
            long n = submit("9876543210", 40);
            createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
            var k = loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
            assertThat(k.get(ADMIN + "/enquiries").status()).isEqualTo(403);
            assertThat(k.get(ADMIN + "/enquiries/" + n).status()).isEqualTo(403);
            assertThat(k.post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000")).status()).isEqualTo(403);
            assertThat(k.post(ADMIN + "/enquiries/" + n + "/payments", cash("100")).status()).isEqualTo(403);
            assertThat(k.get(ADMIN + "/setup").status()).isEqualTo(403);

            var m = manager();
            assertThat(m.get(ADMIN + "/setup").<Boolean>json("$.data.canEdit")).isFalse();
            assertThat(m.put(ADMIN + "/setup/hall", "{\"maxGuests\":200}").status()).isEqualTo(403);
            assertThat(m.put(ADMIN + "/setup/rules", "{\"holdHours\":24}").status()).isEqualTo(403);
            assertThat(m.put(ADMIN + "/setup/slots", "{\"windows\":[]}").status()).isEqualTo(403);
            assertThat(m.post(ADMIN + "/setup/packages", "{\"name\":\"Gold\",\"active\":true,\"sortOrder\":0}").status()).isEqualTo(403);
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000")).status()).isEqualTo(200);
        }

        @Test
        void quotationIsValidatedAndShownToTheCustomer() {
            configure();
            var c = loggedInCustomer("9876543210");
            long n = number(c.post(MINE, enquiry(dinner(), 40, null, "")));
            var m = manager();
            var detail = m.get(ADMIN + "/enquiries/" + n);
            assertThat(detail.<List<String>>json("$.data.allowedActions")).contains("QUOTE", "LOST").doesNotContain("HOLD", "CONFIRM");
            assertThat(detail.<String>json("$.data.suggestedAdvanceRule")).isEqualTo("PERCENT:25.00");
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/quote", quote("1000", "2000")).<String>json("$.error.fields[0].field")).isEqualTo("advanceRequiredAmount");
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/quote", quote("1000.555", "10")).status()).isEqualTo(400);
            var q = m.post(ADMIN + "/enquiries/" + n + "/quote", quote("40000.50", "10000.13"));
            assertThat(q.<String>json("$.data.status")).isEqualTo("QUOTED");
            assertThat(q.<String>json("$.data.stage")).isEqualTo("QUOTED");
            var seen = c.get(MINE + "/" + n);
            assertThat(seen.<String>json("$.data.quotation.quotedAmount")).isEqualTo("40000.50");
            assertThat(seen.<String>json("$.data.quotation.advanceRequired")).isEqualTo("10000.13");
            assertThat(seen.<String>json("$.data.quotation.note")).isEqualTo("Includes decor");
            assertThat(auditRows("party_hall.quoted")).hasSize(1);
        }

        @Test
        void holdBlocksTheSlotForOthersUntilItExpiresAndIsThenReleasedAutomatically() {
            configure();
            long a = submit("9876543210", 40);
            long b = submit("9876543211", 50);
            var m = manager();
            m.post(ADMIN + "/enquiries/" + a + "/quote", quote("40000", "10000"));
            m.post(ADMIN + "/enquiries/" + b + "/quote", quote("50000", "12500"));
            assertThat(m.get(ADMIN + "/enquiries/" + a).<List<?>>json("$.data.conflicts")).hasSize(1);

            var held = m.post(ADMIN + "/enquiries/" + a + "/hold", "{}");
            assertThat(held.status()).as(held.body()).isEqualTo(200);
            assertThat(held.<String>json("$.data.status")).isEqualTo("APPROVED");
            Instant expires = Instant.parse(held.json("$.data.quotation.holdExpiresAt"));
            assertThat(Duration.between(Instant.now(), expires)).isBetween(Duration.ofHours(47), Duration.ofHours(49));
            assertThat(client().get("/api/v1/public/party-hall/availability?date=" + eventDay()).<List<Boolean>>json("$.data.slots[*].available"))
                    .containsExactly(true, false);
            assertThat(m.post(ADMIN + "/enquiries/" + b + "/hold", "{}").errorCode()).isEqualTo("SLOT_UNAVAILABLE");
            m.post(ADMIN + "/enquiries/" + b + "/payments", cash("12500"));
            assertThat(m.post(ADMIN + "/enquiries/" + b + "/confirm", "{}").errorCode()).isEqualTo("SLOT_UNAVAILABLE");
            assertThat(loggedInCustomer("9876543212").post(MINE, enquiry(dinner(), 40, null, "")).errorCode()).isEqualTo("SLOT_UNAVAILABLE");

            clock.advance(Duration.ofHours(49));
            // Even before the sweep runs, an expired hold no longer blocks the slot for customers…
            assertThat(client().get("/api/v1/public/party-hall/availability?date=" + eventDay()).<List<Boolean>>json("$.data.slots[*].available"))
                    .containsExactly(true, true);
            // …and the sweep releases it.
            assertThat(staffService.releaseExpiredHolds()).isEqualTo(1);
            assertThat(status(a)).isEqualTo("QUOTED");
            assertThat(jdbc.queryForObject("select hold_expires_at is null from party_hall_bookings where enquiry_number = ?", Boolean.class, a)).isTrue();
            assertThat(auditRows("party_hall.hold_expired")).hasSize(1);
            assertThat(jdbc.queryForObject("select count(*) from party_hall_booking_history where note = 'Date hold expired'", Long.class)).isEqualTo(1);
            assertThat(staffService.releaseExpiredHolds()).isZero();
        }

        @Test
        void anExpiredHoldIsReleasedInsideConfirmationSoTheSweepTimingNeverMatters() {
            configure();
            long a = submit("9876543210", 40);
            long b = submit("9876543211", 50);
            var m = manager();
            m.post(ADMIN + "/enquiries/" + a + "/quote", quote("40000", "10000"));
            m.post(ADMIN + "/enquiries/" + b + "/quote", quote("50000", "12500"));
            m.post(ADMIN + "/enquiries/" + a + "/hold", "{}");
            m.post(ADMIN + "/enquiries/" + b + "/payments", cash("12500"));
            clock.advance(Duration.ofHours(49));
            m = relogManager();
            var confirmed = m.post(ADMIN + "/enquiries/" + b + "/confirm", "{}"); // no sweep has run
            assertThat(confirmed.status()).as(confirmed.body()).isEqualTo(200);
            assertThat(status(a)).isEqualTo("QUOTED");
            assertThat(status(b)).isEqualTo("CONFIRMED");
        }

        @Test
        void holdsNeedTheConfiguredLengthAndCanBeReleasedByStaff() {
            configure();
            jdbc.update("update restaurant_settings set hall_hold_hours = null");
            long a = submit("9876543210", 40);
            var m = manager();
            m.post(ADMIN + "/enquiries/" + a + "/quote", quote("40000", "10000"));
            assertThat(m.get(ADMIN + "/enquiries/" + a).<List<String>>json("$.data.allowedActions")).doesNotContain("HOLD");
            assertThat(m.post(ADMIN + "/enquiries/" + a + "/hold", "{}").errorCode()).isEqualTo("HOLD_NOT_CONFIGURED");
            jdbc.update("update restaurant_settings set hall_hold_hours = 24");
            assertThat(m.post(ADMIN + "/enquiries/" + a + "/hold", "{}").<String>json("$.data.status")).isEqualTo("APPROVED");
            assertThat(m.post(ADMIN + "/enquiries/" + a + "/release-hold", "{}").<String>json("$.data.status")).isEqualTo("QUOTED");
            assertThat(auditRows("party_hall.hold_released")).hasSize(1);
        }

        @Test
        void confirmationRequiresTheFullAdvanceWithNoOverride() {
            configure();
            long n = submit("9876543210", 40);
            var m = manager();
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}").errorCode()).isEqualTo("INVALID_TRANSITION"); // not quoted
            m.post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000"));
            m.post(ADMIN + "/enquiries/" + n + "/hold", "{}");
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}").errorCode()).isEqualTo("ADVANCE_NOT_RECEIVED");
            m.post(ADMIN + "/enquiries/" + n + "/payments", cash("9999.99"));
            assertThat(m.get(ADMIN + "/enquiries/" + n).<List<String>>json("$.data.allowedActions")).doesNotContain("CONFIRM");
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}").errorCode()).isEqualTo("ADVANCE_NOT_RECEIVED");
            // The database refuses an underpaid confirmation even if the application were bypassed.
            assertThatThrownBy(() -> jdbc.update("update party_hall_bookings set status = 'CONFIRMED' where enquiry_number = ?", n))
                    .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_phb_confirm_paid");
            m.post(ADMIN + "/enquiries/" + n + "/payments", "{\"kind\":\"ADVANCE\",\"method\":\"UPI_MANUAL\",\"amount\":0.01,\"reference\":\"UPI-123\"}");
            var ok = m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}");
            assertThat(ok.<String>json("$.data.status")).isEqualTo("CONFIRMED");
            assertThat(ok.<String>json("$.data.quotation.advancePaid")).isEqualTo("10000.00");
            assertThat(auditRows("party_hall.confirmed")).hasSize(1);
        }

        @Test
        void concurrentConfirmationsOfTheSameSlotProduceExactlyOneBooking() {
            configure();
            long a = submit("9876543210", 40);
            long b = submit("9876543211", 50);
            var m = manager();
            for (long n : List.of(a, b)) {
                m.post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000"));
                m.post(ADMIN + "/enquiries/" + n + "/payments", cash("10000"));
            }
            var mm = m;
            var results = List.of(a, b).stream()
                    .map(n -> CompletableFuture.supplyAsync(() -> mm.post(ADMIN + "/enquiries/" + n + "/confirm", "{}"))).toList()
                    .stream().map(CompletableFuture::join).toList();
            assertThat(results).filteredOn(r -> r.status() == 200).hasSize(1);
            assertThat(results).filteredOn(r -> r.status() == 409).singleElement()
                    .satisfies(r -> assertThat(r.errorCode()).isEqualTo("SLOT_UNAVAILABLE"));
            assertThat(jdbc.queryForObject("select count(*) from party_hall_bookings where status = 'CONFIRMED'", Long.class)).isEqualTo(1);
        }

        @Test
        void concurrentHoldsOfTheSameSlotProduceExactlyOneHold() {
            configure();
            long a = submit("9876543210", 40);
            long b = submit("9876543211", 50);
            var m = manager();
            m.post(ADMIN + "/enquiries/" + a + "/quote", quote("40000", "10000"));
            m.post(ADMIN + "/enquiries/" + b + "/quote", quote("40000", "10000"));
            var mm = m;
            var results = List.of(a, b).stream()
                    .map(n -> CompletableFuture.supplyAsync(() -> mm.post(ADMIN + "/enquiries/" + n + "/hold", "{}"))).toList()
                    .stream().map(CompletableFuture::join).toList();
            assertThat(results).filteredOn(r -> r.status() == 200).hasSize(1);
            assertThat(jdbc.queryForObject("select count(*) from party_hall_bookings where status = 'APPROVED'", Long.class)).isEqualTo(1);
        }

        @Test
        void manualPaymentsNeedReferencesAreUniqueCappedAndVoidable() {
            configure();
            long n = submit("9876543210", 40);
            var m = manager();
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/payments", cash("100")).errorCode()).isEqualTo("INVALID_TRANSITION"); // before quote
            m.post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000"));
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/payments", "{\"kind\":\"ADVANCE\",\"method\":\"BANK_TRANSFER\",\"amount\":100}")
                    .<String>json("$.error.fields[0].field")).isEqualTo("reference");
            var p1 = m.post(ADMIN + "/enquiries/" + n + "/payments", "{\"kind\":\"ADVANCE\",\"method\":\"BANK_TRANSFER\",\"amount\":6000,\"reference\":\"NEFT-77\"}");
            assertThat(p1.status()).as(p1.body()).isEqualTo(200);
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/payments", "{\"kind\":\"ADVANCE\",\"method\":\"BANK_TRANSFER\",\"amount\":100,\"reference\":\"neft-77\"}")
                    .errorCode()).isEqualTo("DUPLICATE_REFERENCE");
            assertThat(m.post(ADMIN + "/enquiries/" + n + "/payments", cash("34000.01")).<String>json("$.error.fields[0].field")).isEqualTo("amount");
            m.post(ADMIN + "/enquiries/" + n + "/payments", cash("4000"));
            assertThat(jdbc.queryForObject("select advance_paid_amount from party_hall_bookings where enquiry_number = ?", BigDecimal.class, n))
                    .isEqualByComparingTo("10000.00");
            m.post(ADMIN + "/enquiries/" + n + "/confirm", "{}");
            String pid = p1.<String>json("$.data.payments[0].id");
            var underpay = m.post(ADMIN + "/enquiries/" + n + "/payments/" + pid + "/void", "{\"reason\":\"Bounced\"}");
            assertThat(underpay.errorCode()).isEqualTo("VOID_WOULD_UNDERPAY");
            m.post(ADMIN + "/enquiries/" + n + "/payments", "{\"kind\":\"BALANCE\",\"method\":\"CARD_AT_COUNTER\",\"amount\":6000,\"reference\":\"CARD-9\"}");
            var voided = m.post(ADMIN + "/enquiries/" + n + "/payments/" + pid + "/void", "{\"reason\":\"Bounced\"}");
            assertThat(voided.status()).as(voided.body()).isEqualTo(200);
            assertThat(voided.<String>json("$.data.quotation.advancePaid")).isEqualTo("10000.00");
            assertThat(auditRows("party_hall.payment_recorded")).hasSize(3);
            assertThat(auditRows("party_hall.payment_voided")).hasSize(1);
            assertThat(jdbc.queryForObject("select count(*) from booking_payments where recorded_by_user_id is not null and received_at is not null", Long.class)).isEqualTo(3);
        }

        @Test
        void lostCancelAndCompleteFollowTheWorkflow() {
            configure();
            long a = submit("9876543210", 40);
            var m = manager();
            assertThat(m.post(ADMIN + "/enquiries/" + a + "/lost", "{\"reason\":\" \"}").status()).isEqualTo(400);
            var lost = m.post(ADMIN + "/enquiries/" + a + "/lost", "{\"reason\":\"Chose another venue\"}");
            assertThat(lost.<String>json("$.data.stage")).isEqualTo("LOST");
            assertThat(m.post(ADMIN + "/enquiries/" + a + "/quote", quote("1", "0")).errorCode()).isEqualTo("INVALID_TRANSITION");
            assertThat(m.get(ADMIN + "/enquiries?status=lost").<List<Integer>>json("$.data.enquiries[*].enquiryNumber")).containsExactly((int) a);

            long b = submit("9876543211", 40);
            m.post(ADMIN + "/enquiries/" + b + "/quote", quote("40000", "0")); // no advance asked
            assertThat(m.post(ADMIN + "/enquiries/" + b + "/confirm", "{}").<String>json("$.data.status")).isEqualTo("CONFIRMED");
            assertThat(m.post(ADMIN + "/enquiries/" + b + "/complete", "{}").errorCode()).isEqualTo("TOO_EARLY");
            clock.advance(Duration.ofDays(11));
            m = relogManager();
            assertThat(m.post(ADMIN + "/enquiries/" + b + "/complete", "{}").<String>json("$.data.status")).isEqualTo("COMPLETED");
        }

        @Test
        void theScheduledSweepReleasesExpiredHolds() {
            configure();
            long a = submit("9876543210", 40);
            var m = manager();
            m.post(ADMIN + "/enquiries/" + a + "/quote", quote("40000", "10000"));
            m.post(ADMIN + "/enquiries/" + a + "/hold", "{}");
            new HoldExpiryJob(staffService).run();
            assertThat(status(a)).isEqualTo("APPROVED");
            clock.advance(Duration.ofHours(48).plusMinutes(1));
            new HoldExpiryJob(staffService).run();
            assertThat(status(a)).isEqualTo("QUOTED");
        }
    }

    // ------------------------------------------------------------------ setup

    @Nested
    class Setup {

        @Test
        void ownerConfiguresTheHallAndEnquiriesOpen() {
            var o = owner();
            assertThat(o.get(ADMIN + "/setup").<Boolean>json("$.data.canEdit")).isTrue();
            var hall = o.put(ADMIN + "/setup/hall", "{\"description\":\"Air-conditioned hall\",\"minGuests\":20,\"maxGuests\":120}");
            assertThat(hall.status()).as(hall.body()).isEqualTo(200);
            assertThat(hall.<List<String>>json("$.data.missing[*].code")).containsExactly("SLOTS");
            var slots = o.put(ADMIN + "/setup/slots", """
                    {"windows":[{"dayOfWeek":6,"opensAt":"19:00","closesAt":"00:30","closesNextDay":true},
                                {"dayOfWeek":6,"opensAt":"12:00","closesAt":"16:00","closesNextDay":false}]}""");
            assertThat(slots.<Boolean>json("$.data.open")).isTrue();
            assertThat(jdbc.queryForList("select opens_at::text from business_hours where service = 'PARTY_HALL' order by opens_at", String.class))
                    .containsExactly("12:00:00", "19:00:00");
            var rules = o.put(ADMIN + "/setup/rules", "{\"advanceType\":\"FIXED\",\"advanceValue\":5000,\"minNoticeDays\":3,\"holdHours\":24,\"cancellationPolicy\":\"Advance is non-refundable\"}");
            assertThat(rules.<Integer>json("$.data.rules.holdHours")).isEqualTo(24);
            var pkg = o.post(ADMIN + "/setup/packages", "{\"name\":\"Gold\",\"inclusions\":\"Starters\\nMain course\",\"pricePerPerson\":650,\"minGuests\":40,\"active\":true,\"sortOrder\":1}");
            assertThat(pkg.status()).as(pkg.body()).isEqualTo(201);
            assertThat(client().get("/api/v1/public/party-hall").<List<String>>json("$.data.packages[*].name")).containsExactly("Gold");
            assertThat(auditRows("party_hall.setup_updated")).hasSize(4);
        }

        @Test
        void invalidSetupIsRefused() {
            var o = owner();
            assertThat(o.put(ADMIN + "/setup/hall", "{\"minGuests\":50,\"maxGuests\":20}").status()).isEqualTo(400);
            assertThat(o.put(ADMIN + "/setup/rules", "{\"advanceType\":\"PERCENT\",\"advanceValue\":120}").status()).isEqualTo(400);
            assertThat(o.put(ADMIN + "/setup/rules", "{\"advanceType\":\"PERCENT\"}").status()).isEqualTo(400);
            assertThat(o.put(ADMIN + "/setup/rules", "{\"holdHours\":0}").status()).isEqualTo(400);
            assertThat(o.put(ADMIN + "/setup/slots", """
                    {"windows":[{"dayOfWeek":1,"opensAt":"12:00","closesAt":"17:00","closesNextDay":false},
                                {"dayOfWeek":1,"opensAt":"16:00","closesAt":"20:00","closesNextDay":false}]}""").status()).isEqualTo(400);
            o.post(ADMIN + "/setup/packages", "{\"name\":\"Gold\",\"active\":true,\"sortOrder\":1}");
            assertThat(o.post(ADMIN + "/setup/packages", "{\"name\":\"gold\",\"active\":true,\"sortOrder\":2}").errorCode()).isEqualTo("PACKAGE_NAME_TAKEN");
        }
    }

    // ------------------------------------------------------------------ Phase 9 preparation

    @Nested
    class OnlinePaymentPreparation {

        @Test
        void withoutAPaymentProviderNoOnlinePaymentIsOffered() {
            configure();
            var c = loggedInCustomer("9876543210");
            var created = c.post(MINE, enquiry(dinner(), 40, null, ""));
            assertThat(created.status()).as(created.body()).isEqualTo(201);
            long n = number(created);
            manager().post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000"));
            var view = c.get(MINE + "/" + n);
            assertThat((Object) view.json("$.data.online")).isNull();
            var pay = c.post(MINE + "/" + n + "/payment/checkout", "{\"kind\":\"ADVANCE\"}");
            assertThat(pay.errorCode()).isEqualTo("ONLINE_PAYMENT_UNAVAILABLE");
            assertThat(jdbc.queryForObject("select count(*) from payments", Long.class)).isZero();
        }

        @Test
        void aVerifiedCaptureRecordsTheAdvanceOnceButDoesNotConfirm() {
            configure();
            long n = submit("9876543210", 40);
            manager().post(ADMIN + "/enquiries/" + n + "/quote", quote("40000", "10000"));
            UUID id = jdbc.queryForObject("select id from party_hall_bookings where enquiry_number = ?", UUID.class, n);
            jdbc.update("""
                    insert into payments (purpose, party_hall_booking_id, method, status, amount, razorpay_order_id, idempotency_key)
                    values ('PARTY_HALL_ADVANCE', ?, 'RAZORPAY', 'CREATED', 10000.00, 'order_H', 'attempt-hall-2')""", id);
            var captured = new VerifiedPaymentEvent("order_H", "pay_H1", VerifiedPaymentEvent.Type.CAPTURED, new BigDecimal("10000.00"),
                    "upi", null, null, PaymentEventSource.WEBHOOK, true, Instant.now());
            assertThat(paymentEvents.apply(captured)).isEqualTo(PaymentEventProcessor.Outcome.APPLIED);
            assertThat(paymentEvents.apply(captured)).isEqualTo(PaymentEventProcessor.Outcome.DUPLICATE);
            assertThat(jdbc.queryForObject("select count(*) from booking_payments where method = 'RAZORPAY' and status = 'RECEIVED'", Long.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("select advance_paid_amount from party_hall_bookings where id = ?", BigDecimal.class, id)).isEqualByComparingTo("10000.00");
            assertThat(status(n)).isEqualTo("QUOTED"); // staff still confirm
            var wrong = new VerifiedPaymentEvent("order_H", "pay_H2", VerifiedPaymentEvent.Type.CAPTURED, new BigDecimal("1.00"),
                    "upi", null, null, PaymentEventSource.WEBHOOK, true, Instant.now());
            assertThat(paymentEvents.apply(wrong)).isIn(PaymentEventProcessor.Outcome.AMOUNT_MISMATCH, PaymentEventProcessor.Outcome.IGNORED_ALREADY_FINAL);
        }
    }
}
