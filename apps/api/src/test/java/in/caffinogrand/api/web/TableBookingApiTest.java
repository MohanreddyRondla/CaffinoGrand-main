package in.caffinogrand.api.web;

import in.caffinogrand.api.bookings.domain.RestaurantTable;
import in.caffinogrand.api.bookings.service.TableAllocator;
import in.caffinogrand.api.support.ApiClient;
import in.caffinogrand.api.support.WebIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 7 table booking through the real HTTP stack (session, CSRF, method security) with
 * PostgreSQL and Redis: readiness gate, availability, table combinations, customer booking,
 * concurrency, the staff workflow, permissions and setup.
 */
class TableBookingApiTest extends WebIntegrationTest {

    static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    static final String BOOK = "/api/v1/customers/me/table-bookings";
    static final String ADMIN = "/api/v1/admin/table-bookings";

    @AfterEach
    void cleanBookings() {
        jdbc.execute("TRUNCATE table_bookings, restaurant_tables, business_hours CASCADE");
        jdbc.update("""
                update restaurant_settings set table_booking_enabled = true, table_booking_duration_minutes = null,
                       table_turnover_buffer_minutes = null, booking_grace_period_minutes = null, booking_advance_days = null,
                       max_guests_per_booking = null, approval_required_above_guests = null,
                       table_cancellation_cutoff_minutes = null, table_cancellation_policy = null""");
    }

    // ------------------------------------------------------------------ fixtures

    /** Opens booking: 60-minute slots, no buffer, 7 days ahead, up to 12 guests, 10:00–22:00 every day. */
    private void configure() {
        jdbc.update("""
                update restaurant_settings set table_booking_duration_minutes = 60, table_turnover_buffer_minutes = 0,
                       booking_advance_days = 7, max_guests_per_booking = 12""");
        for (int d = 1; d <= 7; d++) {
            jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('TABLE_BOOKING', ?, '10:00', '22:00')", d);
        }
        table("T1", "Indoor", 2, 4, true, 1);
        table("T2", "Indoor", 2, 4, true, 2);
        table("P1", "Patio", 1, 2, false, 3);
    }

    private UUID table(String code, String area, int min, int max, boolean combinable, int sort) {
        return jdbc.queryForObject("""
                insert into restaurant_tables (code, seating_area, min_capacity, max_capacity, combinable, sort_order)
                values (?, ?, ?, ?, ?, ?) returning id""", UUID.class, code, area, min, max, combinable, sort);
    }

    private static LocalDate tomorrow() {
        return LocalDate.now(IST).plusDays(1);
    }

    private static Instant at(LocalDate date, int hour) {
        return date.atTime(LocalTime.of(hour, 0)).atZone(IST).toInstant();
    }

    private static String booking(Instant start, int guests, String extra) {
        return "{\"startsAt\":\"" + start + "\",\"partySize\":" + guests + ",\"guestName\":\"Asha Rao\"" + extra + "}";
    }

    private static long number(ApiClient.Response r) {
        return ((Number) r.json("$.data.bookingNumber")).longValue();
    }

    private ApiClient owner() {
        createStaff("owner@caffino.test", OWNER_PASSWORD, "OWNER");
        return loggedInStaff("owner@caffino.test", OWNER_PASSWORD);
    }

    private ApiClient manager() {
        createStaff("manager@caffino.test", MANAGER_PASSWORD, "MANAGER");
        return loggedInStaff("manager@caffino.test", MANAGER_PASSWORD);
    }

    private ApiClient kitchen() {
        createStaff("kitchen@caffino.test", KITCHEN_PASSWORD, "KITCHEN_STAFF");
        return loggedInStaff("kitchen@caffino.test", KITCHEN_PASSWORD);
    }

    private ApiClient.Response availability(LocalDate date, int guests, String seating) {
        return client().get("/api/v1/public/table-booking/availability?date=" + date + "&guests=" + guests
                + (seating == null ? "" : "&seating=" + seating));
    }

    private Map<String, Object> slot(ApiClient.Response r, Instant start) {
        List<Map<String, Object>> slots = r.json("$.data.slots");
        return slots.stream().filter(s -> Instant.parse((String) s.get("startsAt")).equals(start)).findFirst().orElseThrow();
    }

    private long allocations(long bookingNumber) {
        return jdbc.queryForObject("""
                select count(*) from table_booking_tables a join table_bookings b on b.id = a.booking_id
                 where b.booking_number = ?""", Long.class, bookingNumber);
    }

    // ------------------------------------------------------------------ readiness

    @Nested
    class Readiness {

        @Test
        void nothingIsPublishedUntilRequiredSettingsAreConfigured() {
            var info = client().get("/api/v1/public/table-booking");
            assertThat(info.status()).isEqualTo(200);
            assertThat(info.<Boolean>json("$.data.open")).isFalse();
            assertThat(info.<List<?>>json("$.data.dates")).isEmpty();
            assertThat(info.<Object>json("$.data.maxGuests")).isNull();
            assertThat(availability(tomorrow(), 2, null).errorCode()).isEqualTo("BOOKING_UNAVAILABLE");
            var c = loggedInCustomer("9876543210");
            assertThat(c.post(BOOK, booking(at(tomorrow(), 12), 2, "")).errorCode()).isEqualTo("BOOKING_UNAVAILABLE");
        }

        @Test
        void staffSeeExactlyWhatIsMissing() {
            var list = owner().get(ADMIN + "?range=today");
            assertThat(list.status()).isEqualTo(200);
            assertThat(list.<Boolean>json("$.data.onlineOpen")).isFalse();
            assertThat(list.<List<String>>json("$.data.missing[*].code"))
                    .containsExactly("DURATION", "TURNOVER_BUFFER", "ADVANCE_DAYS", "MAX_GUESTS", "HOURS", "TABLES");
        }

        @Test
        void switchingBookingOffClosesItEvenWhenConfigured() {
            configure();
            assertThat(client().get("/api/v1/public/table-booking").<Boolean>json("$.data.open")).isTrue();
            jdbc.update("update restaurant_settings set table_booking_enabled = false");
            assertThat(client().get("/api/v1/public/table-booking").<Boolean>json("$.data.open")).isFalse();
        }

        @Test
        void infoPublishesOnlyConfiguredValues() {
            configure();
            var info = client().get("/api/v1/public/table-booking");
            assertThat(info.<List<String>>json("$.data.dates")).hasSize(8).first().isEqualTo(LocalDate.now(IST).toString());
            assertThat(info.<Integer>json("$.data.maxGuests")).isEqualTo(12);
            assertThat(info.<Object>json("$.data.approvalAboveGuests")).isNull();
            assertThat(info.<List<String>>json("$.data.seatingAreas")).containsExactly("Indoor", "Patio");
            assertThat(info.<Object>json("$.data.cancellationPolicy")).isNull();
        }
    }

    // ------------------------------------------------------------------ availability

    @Nested
    class Availability {

        @Test
        void slotsFollowHoursAndSlotLength() {
            configure();
            var r = availability(tomorrow(), 2, null);
            assertThat(r.status()).as(r.body()).isEqualTo(200);
            List<String> starts = r.json("$.data.slots[*].startsAt");
            assertThat(starts).hasSize(12); // 10:00 … 21:00, each slot ends by 22:00
            assertThat(Instant.parse(starts.getFirst())).isEqualTo(at(tomorrow(), 10));
            assertThat(r.<List<String>>json("$.data.slots[*].status")).containsOnly("AVAILABLE");
        }

        @Test
        void largeGroupsAreOfferedJoinedTablesInsteadOfBeingTurnedAway() {
            configure();
            var r = availability(tomorrow(), 7, null);
            Map<String, Object> s = slot(r, at(tomorrow(), 12));
            assertThat(s.get("status")).isEqualTo("AVAILABLE");
            List<Map<String, Object>> options = (List<Map<String, Object>>) s.get("options");
            assertThat(options).singleElement().satisfies(o -> {
                assertThat(o.get("seatingArea")).isEqualTo("Indoor");
                assertThat(o.get("tables")).isEqualTo(2);
                assertThat(o.get("seats")).isEqualTo(8);
                assertThat(o.get("combined")).isEqualTo(true);
            });
            assertThat(r.<Boolean>json("$.data.partyHallSuggested")).isFalse();
        }

        @Test
        void groupsAboveTheMaximumAreDirectedToThePartyHall() {
            configure();
            var r = availability(tomorrow(), 13, null);
            assertThat(r.<Boolean>json("$.data.partyHallSuggested")).isTrue();
            assertThat(r.<List<?>>json("$.data.slots")).isEmpty();
            var c = loggedInCustomer("9876543210");
            var res = c.post(BOOK, booking(at(tomorrow(), 12), 13, ""));
            assertThat(res.status()).isEqualTo(422);
            assertThat(res.errorCode()).isEqualTo("PARTY_TOO_LARGE");
        }

        @Test
        void seatingPreferenceLimitsTheTablesAndUnknownAreasAreRejected() {
            configure();
            assertThat(slot(availability(tomorrow(), 4, "Patio"), at(tomorrow(), 12)).get("status")).isEqualTo("FULL");
            assertThat(slot(availability(tomorrow(), 2, "Patio"), at(tomorrow(), 12)).get("status")).isEqualTo("AVAILABLE");
            assertThat(availability(tomorrow(), 2, "Rooftop").errorCode()).isEqualTo("VALIDATION_FAILED");
        }

        @Test
        void datesOutsideTheAdvanceWindowAreRejected() {
            configure();
            assertThat(availability(LocalDate.now(IST).plusDays(8), 2, null).errorCode()).isEqualTo("VALIDATION_FAILED");
            assertThat(availability(LocalDate.now(IST).minusDays(1), 2, null).errorCode()).isEqualTo("VALIDATION_FAILED");
        }

        @Test
        void approvalThresholdMarksSlots() {
            configure();
            jdbc.update("update restaurant_settings set approval_required_above_guests = 6");
            assertThat(slot(availability(tomorrow(), 6, null), at(tomorrow(), 12)).get("status")).isEqualTo("AVAILABLE");
            assertThat(slot(availability(tomorrow(), 7, null), at(tomorrow(), 12)).get("status")).isEqualTo("NEEDS_APPROVAL");
        }

        @Test
        void allocatorPrefersTheSmallestFittingTableThenTheTightestCombination() {
            RestaurantTable two = new RestaurantTable("A", 2);
            RestaurantTable four = new RestaurantTable("B", 4);
            RestaurantTable six = new RestaurantTable("C", 6);
            for (RestaurantTable t : List.of(two, four, six)) t.setCombinable(true);
            assertThat(TableAllocator.allocate(List.of(six, four, two), 3, null).orElseThrow().tables()).containsExactly(four);
            var big = TableAllocator.allocate(List.of(six, four, two), 8, null).orElseThrow();
            assertThat(big.seats()).isEqualTo(8);
            assertThat(big.tables()).containsExactlyInAnyOrder(six, two);
            assertThat(TableAllocator.allocate(List.of(six, four, two), 13, null)).isEmpty();
            four.setCombinable(false);
            assertThat(TableAllocator.allocate(List.of(six, four, two), 9, null)).isEmpty();
        }
    }

    // ------------------------------------------------------------------ customer booking

    @Nested
    class CustomerBooking {

        @Test
        void bookingConfirmsInstantlyAndUsesTheVerifiedPhone() {
            configure();
            var c = loggedInCustomer("9876543210");
            var r = c.post(BOOK, booking(at(tomorrow(), 12), 3, ",\"seatingArea\":\"Indoor\",\"occasion\":\"Birthday\""));
            assertThat(r.status()).as(r.body()).isEqualTo(201);
            assertThat(r.<String>json("$.data.status")).isEqualTo("CONFIRMED");
            assertThat(r.<String>json("$.data.guestPhone")).isEqualTo("+919876543210");
            assertThat(r.<Integer>json("$.data.tableCount")).isEqualTo(1);
            assertThat(Instant.parse(r.json("$.data.endsAt"))).isEqualTo(at(tomorrow(), 13));
            assertThat(r.<Boolean>json("$.data.cancellation.allowed")).isFalse(); // no cutoff configured
            assertThat(auditRows("table_booking.created")).hasSize(1);

            var again = c.post(BOOK, booking(at(tomorrow(), 12), 3, ",\"seatingArea\":\"Indoor\",\"occasion\":\"Birthday\""));
            assertThat(again.status()).isEqualTo(200);
            assertThat(number(again)).isEqualTo(number(r));
            assertThat(jdbc.queryForObject("select count(*) from table_bookings", Long.class)).isEqualTo(1);
        }

        @Test
        void largeGroupBookingJoinsTables() {
            configure();
            var r = loggedInCustomer("9876543210").post(BOOK, booking(at(tomorrow(), 19), 8, ""));
            assertThat(r.status()).as(r.body()).isEqualTo(201);
            assertThat(r.<Integer>json("$.data.tableCount")).isEqualTo(2);
            assertThat(r.<Boolean>json("$.data.combinedTables")).isTrue();
        }

        @Test
        void bookingsNeedingApprovalHoldNoTable() {
            configure();
            jdbc.update("update restaurant_settings set approval_required_above_guests = 6");
            var r = loggedInCustomer("9876543210").post(BOOK, booking(at(tomorrow(), 12), 7, ""));
            assertThat(r.status()).as(r.body()).isEqualTo(201);
            assertThat(r.<String>json("$.data.status")).isEqualTo("PENDING_APPROVAL");
            assertThat(allocations(number(r))).isZero();
        }

        @Test
        void onlyPublishedSlotsCanBeBooked() {
            configure();
            var c = loggedInCustomer("9876543210");
            Instant offGrid = at(tomorrow(), 12).plus(Duration.ofMinutes(15));
            Instant afterHours = at(tomorrow(), 22);
            Instant tooFar = at(LocalDate.now(IST).plusDays(8), 12);
            Instant past = at(LocalDate.now(IST).minusDays(1), 12);
            for (Instant bad : List.of(offGrid, afterHours, tooFar, past)) {
                var r = c.post(BOOK, booking(bad, 2, ""));
                assertThat(r.status()).as(bad.toString()).isEqualTo(400);
                assertThat(r.<String>json("$.error.fields[0].field")).isEqualTo("startsAt");
            }
            var badName = c.post(BOOK, "{\"startsAt\":\"" + at(tomorrow(), 12) + "\",\"partySize\":2,\"guestName\":\"<script>\"}");
            assertThat(badName.<String>json("$.error.fields[0].field")).isEqualTo("guestName");
            var badOccasion = c.post(BOOK, booking(at(tomorrow(), 12), 2, ",\"occasion\":\"Wedding party\""));
            assertThat(badOccasion.<String>json("$.error.fields[0].field")).isEqualTo("occasion");
        }

        @Test
        void fullSlotsCannotBeBooked() {
            configure();
            Instant noon = at(tomorrow(), 12);
            assertThat(loggedInCustomer("9876543210").post(BOOK, booking(noon, 8, "")).status()).isEqualTo(201); // T1+T2
            assertThat(loggedInCustomer("9876543211").post(BOOK, booking(noon, 2, "")).status()).isEqualTo(201); // P1
            assertThat(slot(availability(tomorrow(), 1, null), noon).get("status")).isEqualTo("FULL");
            var r = loggedInCustomer("9876543212").post(BOOK, booking(noon, 2, ""));
            assertThat(r.status()).isEqualTo(409);
            assertThat(r.errorCode()).isEqualTo("SLOT_FULL");
            // The next hour is free again.
            assertThat(slot(availability(tomorrow(), 2, null), at(tomorrow(), 13)).get("status")).isEqualTo("AVAILABLE");
        }

        @Test
        void turnoverBufferKeepsTheTableBlockedAfterTheSlot() {
            configure();
            jdbc.update("update restaurant_settings set table_turnover_buffer_minutes = 30");
            jdbc.update("delete from restaurant_tables where code <> 'P1'");
            assertThat(loggedInCustomer("9876543210").post(BOOK, booking(at(tomorrow(), 12), 2, "")).status()).isEqualTo(201);
            assertThat(slot(availability(tomorrow(), 2, null), at(tomorrow(), 13)).get("status")).isEqualTo("FULL");
            assertThat(slot(availability(tomorrow(), 2, null), at(tomorrow(), 14)).get("status")).isEqualTo("AVAILABLE");
        }

        @Test
        void concurrentRequestsForTheLastTableProduceExactlyOneBooking() {
            configure();
            jdbc.update("delete from restaurant_tables where code <> 'P1'");
            Instant noon = at(tomorrow(), 12);
            List<ApiClient> customers = new ArrayList<>();
            for (int i = 0; i < 6; i++) customers.add(loggedInCustomer("98765432" + (10 + i)));
            List<CompletableFuture<ApiClient.Response>> calls = customers.stream()
                    .map(c -> CompletableFuture.supplyAsync(() -> c.post(BOOK, booking(noon, 2, "")))).toList();
            List<ApiClient.Response> results = calls.stream().map(CompletableFuture::join).toList();
            assertThat(results).filteredOn(r -> r.status() == 201).hasSize(1);
            assertThat(results).filteredOn(r -> r.status() == 409).allSatisfy(r -> assertThat(r.errorCode()).isEqualTo("SLOT_FULL")).hasSize(5);
            assertThat(jdbc.queryForObject("select count(*) from table_booking_tables", Long.class)).isEqualTo(1);
        }

        @Test
        void customersSeeOnlyTheirOwnBookings() {
            configure();
            long n = number(loggedInCustomer("9876543210").post(BOOK, booking(at(tomorrow(), 12), 2, "")));
            assertThat(loggedInCustomer("9876543211").get(BOOK + "/" + n).status()).isEqualTo(404);
            assertThat(client().get(BOOK + "/" + n).status()).isEqualTo(401);
            assertThat(client().post(BOOK, booking(at(tomorrow(), 12), 2, "")).status()).isEqualTo(401);
            assertThat(owner().post(BOOK, booking(at(tomorrow(), 12), 2, "")).status()).isEqualTo(403);
        }

        @Test
        void cancellationFollowsTheConfiguredCutoffOnly() {
            configure();
            var c = loggedInCustomer("9876543210");
            long n = number(c.post(BOOK, booking(at(tomorrow(), 12), 2, "")));
            assertThat(c.post(BOOK + "/" + n + "/cancel", "{}").errorCode()).isEqualTo("CANCELLATION_UNAVAILABLE");

            jdbc.update("update restaurant_settings set table_cancellation_cutoff_minutes = 120");
            var ok = c.post(BOOK + "/" + n + "/cancel", "{}");
            assertThat(ok.status()).as(ok.body()).isEqualTo(200);
            assertThat(ok.<String>json("$.data.status")).isEqualTo("CANCELLED");
            assertThat(slot(availability(tomorrow(), 2, "Patio"), at(tomorrow(), 12)).get("status")).isEqualTo("AVAILABLE"); // P1 freed

            long late = number(c.post(BOOK, booking(at(tomorrow(), 15), 2, "")));
            clock.advance(Duration.between(Instant.now(), at(tomorrow(), 14)));
            c = loggedInCustomer("9876543210");
            assertThat(c.post(BOOK + "/" + late + "/cancel", "{}").errorCode()).isEqualTo("CANCELLATION_CUTOFF_PASSED");
        }
    }

    // ------------------------------------------------------------------ staff

    @Nested
    class Staff {

        @Test
        void kitchenStaffCannotSeeOrManageBookings() {
            configure();
            var k = kitchen();
            assertThat(k.get(ADMIN).status()).isEqualTo(403);
            assertThat(k.get(ADMIN + "/1").status()).isEqualTo(403);
            assertThat(k.post(ADMIN + "/1/approve", "{}").status()).isEqualTo(403);
            assertThat(k.post(ADMIN, "{\"source\":\"WALK_IN\",\"guestName\":\"Ravi Kumar\",\"phone\":\"9876543210\",\"partySize\":2}").status()).isEqualTo(403);
            assertThat(k.get("/api/v1/admin/table-booking/setup").status()).isEqualTo(403);
            assertThat(k.post("/api/v1/admin/table-booking/tables", "{\"code\":\"X1\",\"minCapacity\":1,\"maxCapacity\":2,\"combinable\":false,\"active\":true,\"sortOrder\":0}").status()).isEqualTo(403);
        }

        @Test
        void managersRunBookingsAndTablesButOnlyOwnersChangeRulesAndHours() {
            configure();
            var m = manager();
            assertThat(m.get(ADMIN).status()).isEqualTo(200);
            var setup = m.get("/api/v1/admin/table-booking/setup");
            assertThat(setup.<Boolean>json("$.data.canEditSettings")).isFalse();
            assertThat(setup.<Boolean>json("$.data.canEditTables")).isTrue();
            assertThat(m.post("/api/v1/admin/table-booking/tables",
                    "{\"code\":\"t9\",\"seatingArea\":\"Indoor\",\"minCapacity\":1,\"maxCapacity\":6,\"combinable\":false,\"active\":true,\"sortOrder\":9}").status())
                    .isEqualTo(201);
            assertThat(m.put("/api/v1/admin/table-booking/settings", "{\"enabled\":true}").status()).isEqualTo(403);
            assertThat(m.put("/api/v1/admin/table-booking/hours", "{\"windows\":[]}").status()).isEqualTo(403);
        }

        @Test
        void approvalAllocatesTablesAndFailsWhenNoneAreFree() {
            configure();
            jdbc.update("update restaurant_settings set approval_required_above_guests = 6");
            Instant noon = at(tomorrow(), 12);
            long pending = number(loggedInCustomer("9876543210").post(BOOK, booking(noon, 7, "")));
            var m = manager();
            var list = m.get(ADMIN + "?range=approval");
            assertThat(list.<List<Integer>>json("$.data.bookings[*].bookingNumber")).containsExactly((int) pending);
            assertThat(list.<List<String>>json("$.data.bookings[0].allowedActions")).contains("APPROVE", "DECLINE");

            var approved = m.post(ADMIN + "/" + pending + "/approve", "{}");
            assertThat(approved.status()).as(approved.body()).isEqualTo(200);
            assertThat(approved.<String>json("$.data.status")).isEqualTo("CONFIRMED");
            assertThat(approved.<List<String>>json("$.data.tables")).containsExactly("T1", "T2");
            assertThat(auditRows("table_booking.approved")).hasSize(1);

            // A second large request for the same time cannot be approved: the joinable tables are taken.
            long second = number(loggedInCustomer("9876543211").post(BOOK, booking(noon.plus(Duration.ofHours(0)), 2, ",\"seatingArea\":\"Patio\"")));
            assertThat(second).isPositive();
            jdbc.update("update restaurant_settings set approval_required_above_guests = 1");
            var blocked = loggedInCustomer("9876543212").post(BOOK, booking(noon, 2, ""));
            assertThat(blocked.errorCode()).isEqualTo("SLOT_FULL");
        }

        @Test
        void approvalIsRefusedWhenTablesWereTakenMeanwhile() {
            configure();
            jdbc.update("update restaurant_settings set approval_required_above_guests = 6");
            Instant noon = at(tomorrow(), 12);
            long pending = number(loggedInCustomer("9876543210").post(BOOK, booking(noon, 7, "")));
            var m = manager();
            var phone = m.post(ADMIN, "{\"source\":\"PHONE\",\"guestName\":\"Ravi Kumar\",\"phone\":\"9876500000\",\"startsAt\":\""
                    + noon + "\",\"partySize\":4,\"seatingArea\":\"Indoor\"}");
            assertThat(phone.status()).as(phone.body()).isEqualTo(201);
            var r = m.post(ADMIN + "/" + pending + "/approve", "{}");
            assertThat(r.status()).isEqualTo(409);
            assertThat(r.errorCode()).isEqualTo("NO_TABLE_AVAILABLE");
            var declined = m.post(ADMIN + "/" + pending + "/decline", "{\"reason\":\"Fully booked at that time\"}");
            assertThat(declined.<String>json("$.data.status")).isEqualTo("DECLINED");
            assertThat(m.post(ADMIN + "/" + pending + "/decline", "{\"reason\":\" \"}").status()).isEqualTo(400);
        }

        @Test
        void seatCompleteAndNoShowFollowTheWorkflow() {
            configure();
            jdbc.update("update restaurant_settings set booking_grace_period_minutes = 15");
            var c = loggedInCustomer("9876543210");
            long a = number(c.post(BOOK, booking(at(tomorrow(), 12), 2, "")));
            long b = number(c.post(BOOK, booking(at(tomorrow(), 14), 2, "")));
            var m = manager();
            assertThat(m.post(ADMIN + "/" + a + "/seat", "{}").errorCode()).isEqualTo("TOO_EARLY");
            assertThat(m.post(ADMIN + "/" + a + "/complete", "{}").errorCode()).isEqualTo("INVALID_TRANSITION");

            clock.advance(Duration.between(Instant.now(), at(tomorrow(), 12).plus(Duration.ofMinutes(5))));
            m = loggedInStaff("manager@caffino.test", MANAGER_PASSWORD); // the earlier session has expired
            var seated = m.post(ADMIN + "/" + a + "/seat", "{}");
            assertThat(seated.<String>json("$.data.status")).isEqualTo("SEATED");
            assertThat(seated.<List<String>>json("$.data.allowedActions")).containsExactly("COMPLETE");
            var done = m.post(ADMIN + "/" + a + "/complete", "{}");
            assertThat(done.<String>json("$.data.status")).isEqualTo("COMPLETED");
            assertThat(jdbc.queryForObject("""
                    select a.booking_status from table_booking_tables a join table_bookings b on b.id = a.booking_id
                     where b.booking_number = ?""", String.class, a)).isEqualTo("COMPLETED"); // table released

            clock.advance(Duration.ofMinutes(125)); // 14:10 — inside the 15-minute grace period
            assertThat(m.post(ADMIN + "/" + b + "/no-show", "{}").errorCode()).isEqualTo("TOO_EARLY");
            clock.advance(Duration.ofMinutes(10));
            assertThat(m.post(ADMIN + "/" + b + "/no-show", "{}").<String>json("$.data.status")).isEqualTo("NO_SHOW");
            assertThat(auditRows("table_booking.no_show")).hasSize(1);
        }

        @Test
        void walkInsAreSeatedNowAndPhoneBookingsAreConfirmed() {
            configure();
            var m = manager();
            var walkIn = m.post(ADMIN, "{\"source\":\"WALK_IN\",\"guestName\":\"Ravi Kumar\",\"phone\":\"+91 98765 00000\",\"partySize\":3}");
            assertThat(walkIn.status()).as(walkIn.body()).isEqualTo(201);
            assertThat(walkIn.<String>json("$.data.status")).isEqualTo("SEATED");
            assertThat(walkIn.<String>json("$.data.source")).isEqualTo("WALK_IN");
            assertThat(walkIn.<String>json("$.data.guestPhone")).isEqualTo("+919876500000");
            assertThat(walkIn.<List<String>>json("$.data.tables")).hasSize(1);

            // Staff are limited by free tables, not by the online maximum.
            jdbc.update("update restaurant_settings set max_guests_per_booking = 4");
            var phone = m.post(ADMIN, "{\"source\":\"PHONE\",\"guestName\":\"Meera Shah\",\"phone\":\"9876500001\",\"startsAt\":\""
                    + at(tomorrow(), 20) + "\",\"partySize\":8}");
            assertThat(phone.status()).as(phone.body()).isEqualTo(201);
            assertThat(phone.<String>json("$.data.status")).isEqualTo("CONFIRMED");
            assertThat(phone.<List<String>>json("$.data.tables")).containsExactly("T1", "T2");

            assertThat(m.post(ADMIN, "{\"source\":\"PHONE\",\"guestName\":\"Meera Shah\",\"phone\":\"12345\",\"startsAt\":\""
                    + at(tomorrow(), 21) + "\",\"partySize\":2}").<String>json("$.error.fields[0].field")).isEqualTo("phone");
            assertThat(m.post(ADMIN, "{\"source\":\"PHONE\",\"guestName\":\"Meera Shah\",\"phone\":\"9876500002\",\"partySize\":2}")
                    .<String>json("$.error.fields[0].field")).isEqualTo("startsAt");
            var today = m.get(ADMIN + "?range=today");
            assertThat(today.<Integer>json("$.data.capacity.totalTables")).isEqualTo(3);
        }
    }

    // ------------------------------------------------------------------ setup

    @Nested
    class Setup {

        @Test
        void ownerConfiguresEverythingAndBookingOpens() {
            var o = owner();
            var settings = o.put("/api/v1/admin/table-booking/settings", """
                    {"enabled":true,"durationMinutes":90,"turnoverBufferMinutes":15,"advanceDays":14,"maxGuests":10,
                     "approvalAboveGuests":null,"gracePeriodMinutes":null,"cancellationCutoffMinutes":null,"cancellationPolicy":" "}""");
            assertThat(settings.status()).as(settings.body()).isEqualTo(200);
            assertThat(settings.<List<String>>json("$.data.missing[*].code")).containsExactly("HOURS", "TABLES");
            assertThat(settings.<Object>json("$.data.settings.cancellationPolicy")).isNull();

            var hours = o.put("/api/v1/admin/table-booking/hours", """
                    {"windows":[{"dayOfWeek":5,"opensAt":"18:00","closesAt":"01:00","closesNextDay":true},
                                {"dayOfWeek":1,"opensAt":"12:00","closesAt":"15:00","closesNextDay":false}]}""");
            assertThat(hours.status()).as(hours.body()).isEqualTo(200);
            assertThat(hours.<List<?>>json("$.data.hours")).hasSize(2);
            // Times are stored exactly as entered (no time-zone shift on the time columns).
            assertThat(jdbc.queryForList("select opens_at::text || '-' || closes_at::text from business_hours order by day_of_week", String.class))
                    .containsExactly("12:00:00-15:00:00", "18:00:00-01:00:00");
            assertThat(hours.<String>json("$.data.hours[0].opensAt")).startsWith("12:00");

            var table = o.post("/api/v1/admin/table-booking/tables",
                    "{\"code\":\"w1\",\"seatingArea\":\"Window\",\"minCapacity\":2,\"maxCapacity\":4,\"combinable\":true,\"active\":true,\"sortOrder\":1}");
            assertThat(table.status()).as(table.body()).isEqualTo(201);
            assertThat(table.<Boolean>json("$.data.open")).isTrue();
            assertThat(table.<String>json("$.data.tables[0].code")).isEqualTo("W1");
            assertThat(auditRows("table_booking.settings_updated")).hasSize(1);
            assertThat(auditRows("restaurant_table.saved")).hasSize(1);
            assertThat(client().get("/api/v1/public/table-booking").<Boolean>json("$.data.open")).isTrue();
        }

        @Test
        void invalidSetupIsRejected() {
            configure();
            var o = owner();
            assertThat(o.put("/api/v1/admin/table-booking/hours", """
                    {"windows":[{"dayOfWeek":1,"opensAt":"12:00","closesAt":"16:00","closesNextDay":false},
                                {"dayOfWeek":1,"opensAt":"15:00","closesAt":"18:00","closesNextDay":false}]}""").status()).isEqualTo(400);
            assertThat(o.put("/api/v1/admin/table-booking/hours", """
                    {"windows":[{"dayOfWeek":1,"opensAt":"16:00","closesAt":"12:00","closesNextDay":false}]}""").status()).isEqualTo(400);
            assertThat(o.put("/api/v1/admin/table-booking/settings", "{\"enabled\":true,\"durationMinutes\":0}").status()).isEqualTo(400);
            assertThat(o.post("/api/v1/admin/table-booking/tables",
                    "{\"code\":\"t1\",\"minCapacity\":1,\"maxCapacity\":2,\"combinable\":false,\"active\":true,\"sortOrder\":0}").errorCode()).isEqualTo("TABLE_CODE_TAKEN");
            assertThat(o.post("/api/v1/admin/table-booking/tables",
                    "{\"code\":\"X9\",\"minCapacity\":4,\"maxCapacity\":2,\"combinable\":false,\"active\":true,\"sortOrder\":0}").status()).isEqualTo(400);
        }

        @Test
        void aTableWithUpcomingBookingsCannotBeSwitchedOff() {
            configure();
            loggedInCustomer("9876543210").post(BOOK, booking(at(tomorrow(), 12), 2, ",\"seatingArea\":\"Patio\""));
            UUID p1 = jdbc.queryForObject("select id from restaurant_tables where code = 'P1'", UUID.class);
            var r = owner().put("/api/v1/admin/table-booking/tables/" + p1,
                    "{\"code\":\"P1\",\"seatingArea\":\"Patio\",\"minCapacity\":1,\"maxCapacity\":2,\"combinable\":false,\"active\":false,\"sortOrder\":3}");
            assertThat(r.errorCode()).isEqualTo("TABLE_HAS_BOOKINGS");
        }
    }

    // ------------------------------------------------------------------ admin tables are the customer's tables

    /**
     * The tables the admin sets up are the only source of customer availability: no table list exists anywhere
     * else. Whatever is added, resized, switched off or deleted in the admin is what the next customer request sees.
     */
    @Nested
    class AdminTablesReflectOnTheCustomerSite {

        private static final String TABLES = "/api/v1/admin/table-booking/tables";

        private String body(String code, int seats, boolean active) {
            return "{\"code\":\"" + code + "\",\"seatingArea\":null,\"minCapacity\":1,\"maxCapacity\":" + seats
                    + ",\"combinable\":false,\"active\":" + active + ",\"sortOrder\":1}";
        }

        private UUID tableId(String code) {
            return jdbc.queryForObject("select id from restaurant_tables where code = ?", UUID.class, code);
        }

        /** Rules and hours only: the tables come from the admin API in each test. */
        private void rulesAndHours() {
            jdbc.update("""
                    update restaurant_settings set table_booking_duration_minutes = 60, table_turnover_buffer_minutes = 0,
                           booking_advance_days = 7, max_guests_per_booking = 12""");
            for (int d = 1; d <= 7; d++) {
                jdbc.update("insert into business_hours (service, day_of_week, opens_at, closes_at) values ('TABLE_BOOKING', ?, '10:00', '22:00')", d);
            }
        }

        private String status(int guests, int hour) {
            return (String) slot(availability(tomorrow(), guests, null), at(tomorrow(), hour)).get("status");
        }

        @SuppressWarnings("unchecked")
        private Integer seatsOffered(int guests, int hour) {
            List<Map<String, Object>> options = (List<Map<String, Object>>) slot(availability(tomorrow(), guests, null), at(tomorrow(), hour)).get("options");
            return options.isEmpty() ? null : (Integer) options.getFirst().get("seats");
        }

        @Test
        void tablesCreatedInTheAdminDecideWhatCustomersAreOffered() {
            rulesAndHours();
            ApiClient m = manager();
            // Rules and hours are set, but there is no table yet: booking is not open, and staff are told why.
            assertThat(client().get("/api/v1/public/table-booking").<Boolean>json("$.data.open")).isFalse();
            assertThat(m.get(ADMIN + "?range=today").<List<String>>json("$.data.missing[*].code")).containsExactly("TABLES");

            // The example from the brief: T1 seats 2, T2 seats 4, T3 seats 6, T4 seats 4 but is switched off.
            assertThat(m.post(TABLES, body("T1", 2, true)).status()).isEqualTo(201);
            assertThat(m.post(TABLES, body("T2", 4, true)).status()).isEqualTo(201);
            assertThat(m.post(TABLES, body("T3", 6, true)).status()).isEqualTo(201);
            assertThat(m.post(TABLES, body("T4", 4, false)).status()).isEqualTo(201);
            assertThat(jdbc.queryForObject("select count(*) from restaurant_tables", Long.class)).isEqualTo(4); // persisted

            // Open at once, with no restart, and the summary is the three active tables.
            var info = client().get("/api/v1/public/table-booking");
            assertThat(info.<Boolean>json("$.data.open")).isTrue();
            assertThat(info.<Integer>json("$.data.seating.tables")).isEqualTo(3);
            assertThat(info.<Integer>json("$.data.seating.largestTable")).isEqualTo(6);
            assertThat(info.<Integer>json("$.data.seating.largestGroup")).isEqualTo(6);
            assertThat(info.body()).doesNotContain("\"T1\"").doesNotContain(tableId("T1").toString()); // no codes or ids

            // Each group is offered the smallest table that fits it.
            assertThat(seatsOffered(2, 12)).isEqualTo(2);
            assertThat(seatsOffered(4, 12)).isEqualTo(4);
            assertThat(seatsOffered(6, 12)).isEqualTo(6);
            // Seven guests cannot be seated at any time: the answer says so rather than "full today".
            var seven = availability(tomorrow(), 7, null);
            assertThat(seven.<Boolean>json("$.data.seatable")).isFalse();
            assertThat(seven.<List<String>>json("$.data.slots[*].status")).containsOnly("FULL");
            assertThat(availability(tomorrow(), 6, null).<Boolean>json("$.data.seatable")).isTrue();
        }

        @Test
        void aSwitchedOffTableIsNeverOfferedEvenWhenItIsTheOnlyOneFree() {
            rulesAndHours();
            ApiClient m = manager();
            m.post(TABLES, body("T2", 4, true));
            m.post(TABLES, body("T3", 6, true));
            m.post(TABLES, body("T4", 4, false));
            // Two groups of four take T2 and T3 at noon. T4 would fit a third, but it is switched off.
            assertThat(loggedInCustomer("9876543210").post(BOOK, booking(at(tomorrow(), 12), 4, "")).status()).isEqualTo(201);
            assertThat(loggedInCustomer("9876543211").post(BOOK, booking(at(tomorrow(), 12), 4, "")).status()).isEqualTo(201);
            assertThat(status(4, 12)).isEqualTo("FULL");
            assertThat(loggedInCustomer("9876543212").post(BOOK, booking(at(tomorrow(), 12), 4, "")).errorCode()).isEqualTo("SLOT_FULL");
            assertThat(jdbc.queryForObject("select count(*) from table_booking_tables a join restaurant_tables t on t.id = a.table_id where t.code = 'T4'", Long.class)).isZero();
            // The booked tables are held for that hour only.
            assertThat(status(4, 14)).isEqualTo("AVAILABLE");

            // Switching T4 on makes it bookable at once.
            assertThat(m.put(TABLES + "/" + tableId("T4"), body("T4", 4, true)).status()).isEqualTo(200);
            assertThat(status(4, 12)).isEqualTo("AVAILABLE");
        }

        @Test
        void resizingSwitchingOffAndDeletingATableChangeAvailabilityAtOnce() {
            rulesAndHours();
            ApiClient m = manager();
            m.post(TABLES, body("T1", 2, true));
            assertThat(status(4, 12)).isEqualTo("FULL");                          // no table seats four
            assertThat(m.put(TABLES + "/" + tableId("T1"), body("T1", 4, true)).status()).isEqualTo(200);
            assertThat(status(4, 12)).isEqualTo("AVAILABLE");                     // capacity edit applies to the next request
            assertThat(jdbc.queryForObject("select max_capacity from restaurant_tables where code = 'T1'", Integer.class)).isEqualTo(4);

            m.post(TABLES, body("T2", 4, true));
            assertThat(m.put(TABLES + "/" + tableId("T1"), body("T1", 4, false)).status()).isEqualTo(200);
            assertThat(client().get("/api/v1/public/table-booking").<Integer>json("$.data.seating.tables")).isEqualTo(1);

            // Saving the same code again never creates a second record.
            assertThat(m.post(TABLES, body("T2", 4, true)).errorCode()).isEqualTo("TABLE_CODE_TAKEN");
            assertThat(m.post(TABLES, body("t2", 6, true)).errorCode()).isEqualTo("TABLE_CODE_TAKEN");
            assertThat(jdbc.queryForObject("select count(*) from restaurant_tables", Long.class)).isEqualTo(2);

            // An unused table can be deleted; with the last active table gone, online booking closes.
            var deleted = m.delete(TABLES + "/" + tableId("T2"));
            assertThat(deleted.status()).as(deleted.body()).isEqualTo(200);
            assertThat(deleted.<List<String>>json("$.data.tables[*].code")).containsExactly("T1");
            assertThat(client().get("/api/v1/public/table-booking").<Boolean>json("$.data.open")).isFalse();
            assertThat(auditRows("restaurant_table.deleted")).hasSize(1);
        }

        @Test
        void aTableThatHasBeenUsedCannotBeDeletedAndItsBookingStaysSafe() {
            rulesAndHours();
            ApiClient m = manager();
            m.post(TABLES, body("T1", 2, true));
            m.post(TABLES, body("T2", 2, true));
            long n = number(loggedInCustomer("9876543210").post(BOOK, booking(at(tomorrow(), 12), 2, "")));
            String used = jdbc.queryForObject("""
                    select t.code from table_booking_tables a join restaurant_tables t on t.id = a.table_id
                      join table_bookings b on b.id = a.booking_id where b.booking_number = ?""", String.class, n);
            String unused = used.equals("T1") ? "T2" : "T1";

            var refused = m.delete(TABLES + "/" + tableId(used));
            assertThat(refused.status()).isEqualTo(409);
            assertThat(refused.errorCode()).isEqualTo("TABLE_HAS_HISTORY");
            assertThat(allocations(n)).isEqualTo(1);                              // the booking still holds its table
            assertThat(m.get(ADMIN + "/" + n).<String>json("$.data.status")).isEqualTo("CONFIRMED");

            assertThat(m.delete(TABLES + "/" + tableId(unused)).status()).isEqualTo(200);
            assertThat(m.delete(TABLES + "/" + UUID.randomUUID()).status()).isEqualTo(404);
            // Deleting needs tables.manage: kitchen staff and customers cannot; nor can a visitor.
            assertThat(kitchen().delete(TABLES + "/" + tableId(used)).status()).isEqualTo(403);
            assertThat(loggedInCustomer("9876543211").delete(TABLES + "/" + tableId(used)).status()).isEqualTo(403);
            assertThat(client().delete(TABLES + "/" + tableId(used)).status()).isEqualTo(401);
            assertThat(jdbc.queryForObject("select count(*) from restaurant_tables", Long.class)).isEqualTo(1);
        }
    }
}