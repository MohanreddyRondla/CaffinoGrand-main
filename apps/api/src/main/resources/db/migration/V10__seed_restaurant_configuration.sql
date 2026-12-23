-- =====================================================================================
-- V10: restaurant configuration placeholders.
-- Only confirmed facts are filled in: name, city, state, country, currency, timezone,
-- and the service toggles confirmed for launch (self pickup and drive-in on; delivery
-- and COD off; online and pay-at-pickup payments on; free table booking on).
-- Everything else (address, phone, hours, GST, packaging, durations, policies, hall
-- pricing, advance policy) stays NULL until the owner supplies it.
-- accepting_orders stays false until the owner switches ordering on.
-- =====================================================================================

INSERT INTO restaurant_settings (name, city, state, country_code, currency, timezone,
                                 accepting_orders, self_pickup_enabled, drive_in_enabled, delivery_enabled,
                                 online_payment_enabled, pay_at_pickup_enabled, cod_enabled,
                                 table_booking_enabled)
VALUES ('Caffino Grand', 'Karimnagar', 'Telangana', 'IN', 'INR', 'Asia/Kolkata',
        false, true, true, false,
        true, true, false,
        true);

-- The single party hall. Capacity, pricing and description are not known yet.
INSERT INTO party_halls (name, active)
VALUES ('Party Hall', true);
