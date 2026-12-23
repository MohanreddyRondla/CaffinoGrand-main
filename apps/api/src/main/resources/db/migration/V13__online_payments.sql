-- =====================================================================================
-- V13: online payments with Razorpay (Phase 9). Additive only; earlier migrations are unchanged.
--
-- * Party hall balance payments online: payments.purpose gains PARTY_HALL_BALANCE.
-- * One Razorpay attempt per food order: retries reuse the same Razorpay order, so a customer can
--   never be charged twice for one order (Razorpay accepts only one successful payment per order).
-- * At most one open (CREATED / FAILED) online attempt per party hall booking.
-- * Refunds: where they came from (staff, order rejection, a payment that arrived after the order
--   was closed, or a refund made in the Razorpay Dashboard) and submission tracking for retries.
-- * booking_payments.refunded_amount: online hall payments can be partly refunded; the received
--   total (party_hall_bookings.advance_paid_amount) now counts amount − refunded_amount, so the
--   Phase 8 rule "a confirmed booking keeps its full advance" (ck_phb_confirm_paid) still holds.
-- * payment_reconciliation_reports: the daily (and on-demand) reconciliation summary.
-- =====================================================================================

-- ------------------------------------------------------------------ payment purpose
ALTER TABLE payments
    DROP CONSTRAINT ck_pay_purpose,
    DROP CONSTRAINT ck_pay_target;
ALTER TABLE payments
    ADD CONSTRAINT ck_pay_purpose CHECK (purpose IN ('ORDER', 'PARTY_HALL_ADVANCE', 'PARTY_HALL_BALANCE')),
    ADD CONSTRAINT ck_pay_target CHECK (
        (purpose = 'ORDER' AND order_id IS NOT NULL AND party_hall_booking_id IS NULL) OR
        (purpose IN ('PARTY_HALL_ADVANCE', 'PARTY_HALL_BALANCE') AND party_hall_booking_id IS NOT NULL AND order_id IS NULL));

-- A food order has at most one Razorpay payment attempt (retries reuse its Razorpay order).
CREATE UNIQUE INDEX ux_payments_one_online_per_order ON payments (order_id)
    WHERE order_id IS NOT NULL AND method = 'RAZORPAY';
-- A party hall booking has at most one open online attempt at a time.
CREATE UNIQUE INDEX ux_payments_one_open_per_hall_booking ON payments (party_hall_booking_id)
    WHERE party_hall_booking_id IS NOT NULL AND status IN ('CREATED', 'FAILED');
-- Online hall payments are never cash: only Razorpay may carry a hall purpose.
ALTER TABLE payments
    ADD CONSTRAINT ck_pay_hall_online CHECK (purpose = 'ORDER' OR method = 'RAZORPAY');
-- Refunded can only be recorded once money was received.
ALTER TABLE payments
    ADD CONSTRAINT ck_pay_refund_state CHECK (
        (status = 'REFUNDED' AND amount_refunded = amount)
            OR (status = 'PARTIALLY_REFUNDED' AND amount_refunded > 0 AND amount_refunded < amount)
            OR (status NOT IN ('REFUNDED', 'PARTIALLY_REFUNDED') AND amount_refunded = 0));

-- ------------------------------------------------------------------ refunds
ALTER TABLE refunds
    ADD COLUMN source          varchar(20)  NOT NULL DEFAULT 'STAFF',
    ADD COLUMN submit_attempts integer      NOT NULL DEFAULT 0,
    ADD COLUMN last_attempt_at timestamptz,
    ADD CONSTRAINT ck_refunds_source CHECK (source IN ('STAFF', 'ORDER_REJECTED', 'LATE_PAYMENT', 'PROVIDER')),
    ADD CONSTRAINT ck_refunds_attempts CHECK (submit_attempts >= 0),
    ADD CONSTRAINT ck_refunds_processed CHECK (status <> 'PROCESSED' OR processed_at IS NOT NULL),
    -- Staff refunds must say who asked for them.
    ADD CONSTRAINT ck_refunds_staff_actor CHECK (source <> 'STAFF' OR initiated_by_user_id IS NOT NULL);
CREATE INDEX ix_refunds_status ON refunds (status, created_at);

-- ------------------------------------------------------------------ hall payments: partial refunds
ALTER TABLE booking_payments
    ADD COLUMN refunded_amount numeric(12, 2) NOT NULL DEFAULT 0,
    ADD CONSTRAINT ck_bp_refunded CHECK (refunded_amount >= 0 AND refunded_amount <= amount),
    -- Only online payments are refunded through the provider; manual ones are voided instead.
    ADD CONSTRAINT ck_bp_refund_online CHECK (refunded_amount = 0 OR method = 'RAZORPAY');

CREATE OR REPLACE FUNCTION sync_hall_advance_paid() RETURNS trigger
    LANGUAGE plpgsql AS
$$
DECLARE
    target uuid := coalesce(NEW.party_hall_booking_id, OLD.party_hall_booking_id);
BEGIN
    UPDATE party_hall_bookings b
    SET advance_paid_amount = (SELECT coalesce(sum(amount - refunded_amount), 0)
                               FROM booking_payments
                               WHERE party_hall_booking_id = target
                                 AND status = 'RECEIVED')
    WHERE b.id = target;
    RETURN NULL;
END;
$$;

-- ------------------------------------------------------------------ reconciliation summary
CREATE TABLE payment_reconciliation_reports
(
    id                uuid PRIMARY KEY        DEFAULT gen_random_uuid(),
    trigger_type      varchar(20)    NOT NULL,
    run_by_user_id    uuid           REFERENCES users (id) ON DELETE SET NULL,
    period_start      timestamptz    NOT NULL,
    period_end        timestamptz    NOT NULL,
    captured_count    integer        NOT NULL,
    captured_amount   numeric(14, 2) NOT NULL,
    refunded_count    integer        NOT NULL,
    refunded_amount   numeric(14, 2) NOT NULL,
    failed_count      integer        NOT NULL,
    checked_count     integer        NOT NULL,
    corrected_count   integer        NOT NULL,
    issue_count       integer        NOT NULL,
    issues            jsonb          NOT NULL DEFAULT '[]'::jsonb,
    provider_reachable boolean       NOT NULL,
    created_at        timestamptz    NOT NULL DEFAULT now(),
    CONSTRAINT ck_prr_trigger CHECK (trigger_type IN ('SCHEDULED', 'MANUAL')),
    CONSTRAINT ck_prr_manual_actor CHECK (trigger_type <> 'MANUAL' OR run_by_user_id IS NOT NULL),
    CONSTRAINT ck_prr_period CHECK (period_end > period_start),
    CONSTRAINT ck_prr_counts CHECK (captured_count >= 0 AND refunded_count >= 0 AND failed_count >= 0
        AND checked_count >= 0 AND corrected_count >= 0 AND issue_count >= 0
        AND captured_amount >= 0 AND refunded_amount >= 0)
);
CREATE INDEX ix_prr_created ON payment_reconciliation_reports (created_at DESC);
