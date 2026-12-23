-- =====================================================================================
-- V11: online ordering (Phase 6). Additive only; earlier migrations are unchanged.
--
--   * orders.checkout_fingerprint: SHA-256 of the normalised checkout request stored with the
--     idempotency key, so a retried "Place order" returns the same order while reusing a key
--     for a different cart is refused.
--   * pickup_details.vehicle_type: drive-in vehicle type (car, two-wheeler, other).
--   * pickup_details.handover_failed_attempts: wrong pickup-code attempts (the code itself is
--     derived on the server with an HMAC and never stored).
--   * A recorded handover must name both the time and the staff member.
--   * Index for the kitchen board's "picked up today" column.
-- =====================================================================================

ALTER TABLE orders
    ADD COLUMN checkout_fingerprint varchar(64),
    ADD CONSTRAINT ck_orders_fingerprint CHECK (checkout_fingerprint IS NULL OR checkout_fingerprint ~ '^[0-9a-f]{64}$');

ALTER TABLE pickup_details
    ADD COLUMN vehicle_type varchar(20),
    ADD COLUMN handover_failed_attempts integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT ck_pd_vehicle_type CHECK (vehicle_type IS NULL OR vehicle_type IN ('CAR', 'TWO_WHEELER', 'OTHER')),
    ADD CONSTRAINT ck_pd_handover_attempts CHECK (handover_failed_attempts >= 0),
    -- handed_over_by_user_id may later become NULL through ON DELETE SET NULL (staff account removed);
    -- a new handover must always record both.
    ADD CONSTRAINT ck_pd_handover_by CHECK (handed_over_by_user_id IS NULL OR handed_over_at IS NOT NULL);

CREATE INDEX ix_orders_completed ON orders (completed_at) WHERE status = 'COMPLETED';
