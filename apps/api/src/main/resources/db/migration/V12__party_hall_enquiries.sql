-- =====================================================================================
-- V12: party hall enquiries (Phase 8). Additive only; earlier migrations are unchanged.
--
-- * hall_hold_hours: how long staff may hold a date after the customer accepts a quotation.
--   NULL = not configured (holding is unavailable until the owner sets it).
-- * quotation_note: optional note sent with the quotation (no itemised lines).
-- * hold_expires_at / held_by_user_id: the temporary date hold (status APPROVED). An expired hold
--   is released by the application (back to QUOTED), which frees the slot in ex_phb_no_overlap.
-- * ck_phb_confirm_paid: a booking can only be (or stay) CONFIRMED / COMPLETED when the
--   received payments cover the required advance. Voiding a payment that would break this fails.
-- =====================================================================================

ALTER TABLE restaurant_settings
    ADD COLUMN hall_hold_hours integer,
    ADD CONSTRAINT ck_rs_hall_hold_hours CHECK (hall_hold_hours IS NULL OR hall_hold_hours > 0);

ALTER TABLE party_hall_bookings
    ADD COLUMN quotation_note  varchar(1000),
    ADD COLUMN hold_expires_at timestamptz,
    ADD COLUMN held_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
    ADD CONSTRAINT ck_phb_advance_within_quote CHECK (
        advance_required_amount IS NULL OR quoted_amount IS NULL OR advance_required_amount <= quoted_amount),
    ADD CONSTRAINT ck_phb_confirm_paid CHECK (
        status NOT IN ('CONFIRMED', 'COMPLETED') OR advance_required_amount IS NULL
        OR advance_paid_amount >= advance_required_amount);

CREATE INDEX ix_phb_hold_expiry ON party_hall_bookings (hold_expires_at) WHERE status = 'APPROVED';
