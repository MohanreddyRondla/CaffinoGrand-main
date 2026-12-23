-- =====================================================================================
-- V7: payments: payment attempts, provider transactions, refunds, webhook events
-- (idempotency), and party hall booking payments (manual advance recording now,
-- Razorpay payment links in Phase 9).
--
-- Integrity rules enforced here:
--   * One successful (authorised/captured) payment per order; failed attempts can retry.
--   * Razorpay order, payment and refund ids are unique, and webhook event ids are stored
--     once, so duplicate webhooks are no-ops.
--   * An order can only be PAID if a captured payment exists (deferred constraint trigger),
--     so a frontend "success" callback alone can never mark an order paid.
--   * The total of refunds can never exceed the payment amount.
-- =====================================================================================

CREATE TABLE payments
(
    id                    uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    purpose               varchar(30)   NOT NULL,
    order_id              uuid          REFERENCES orders (id) ON DELETE RESTRICT,
    party_hall_booking_id uuid          REFERENCES party_hall_bookings (id) ON DELETE RESTRICT,
    method                varchar(20)   NOT NULL,
    status                varchar(20)   NOT NULL,
    amount                numeric(12, 2) NOT NULL,
    amount_refunded       numeric(12, 2) NOT NULL DEFAULT 0,
    currency              varchar(3)    NOT NULL DEFAULT 'INR',
    razorpay_order_id     varchar(64),
    idempotency_key       varchar(64)   NOT NULL,
    collected_by_user_id  uuid          REFERENCES users (id) ON DELETE SET NULL,
    collected_at          timestamptz,
    captured_at           timestamptz,
    failure_reason        varchar(300),
    created_at            timestamptz   NOT NULL DEFAULT now(),
    updated_at            timestamptz   NOT NULL DEFAULT now(),
    version               bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ux_payments_razorpay_order UNIQUE (razorpay_order_id),
    CONSTRAINT ux_payments_idempotency UNIQUE (idempotency_key),
    CONSTRAINT ck_pay_purpose CHECK (purpose IN ('ORDER', 'PARTY_HALL_ADVANCE')),
    CONSTRAINT ck_pay_target CHECK (
        (purpose = 'ORDER' AND order_id IS NOT NULL AND party_hall_booking_id IS NULL) OR
        (purpose = 'PARTY_HALL_ADVANCE' AND party_hall_booking_id IS NOT NULL AND order_id IS NULL)),
    CONSTRAINT ck_pay_method CHECK (method IN ('RAZORPAY', 'CASH', 'UPI_AT_COUNTER')),
    CONSTRAINT ck_pay_status CHECK (status IN ('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'CANCELLED',
                                               'PARTIALLY_REFUNDED', 'REFUNDED')),
    CONSTRAINT ck_pay_amount CHECK (amount > 0),
    CONSTRAINT ck_pay_refunded CHECK (amount_refunded >= 0 AND amount_refunded <= amount),
    CONSTRAINT ck_pay_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_pay_razorpay_ref CHECK ((method = 'RAZORPAY') = (razorpay_order_id IS NOT NULL)),
    -- Counter payments must record who collected the money and when.
    CONSTRAINT ck_pay_counter_collection CHECK (
        method = 'RAZORPAY' OR status NOT IN ('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED')
            OR (collected_by_user_id IS NOT NULL AND collected_at IS NOT NULL)),
    CONSTRAINT ck_pay_captured_at CHECK (status NOT IN ('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED') OR captured_at IS NOT NULL)
);
-- Duplicate payment protection: at most one live successful payment per order / booking.
CREATE UNIQUE INDEX ux_payments_one_success_per_order ON payments (order_id)
    WHERE order_id IS NOT NULL AND status IN ('AUTHORIZED', 'CAPTURED', 'PARTIALLY_REFUNDED');
CREATE INDEX ix_payments_order ON payments (order_id);
CREATE INDEX ix_payments_phb ON payments (party_hall_booking_id);
CREATE INDEX ix_payments_status_created ON payments (status, created_at);
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Append-only record of every provider or counter event for a payment (reconciliation trail).
CREATE TABLE payment_transactions
(
    id                  uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    payment_id          uuid          NOT NULL REFERENCES payments (id) ON DELETE RESTRICT,
    type                varchar(20)   NOT NULL,
    status              varchar(20)   NOT NULL,
    amount              numeric(12, 2) NOT NULL,
    currency            varchar(3)    NOT NULL DEFAULT 'INR',
    razorpay_payment_id varchar(64),
    provider_method     varchar(30),
    error_code          varchar(100),
    error_description   varchar(500),
    signature_verified  boolean       NOT NULL DEFAULT false,
    source              varchar(20)   NOT NULL,
    raw_payload         jsonb,
    occurred_at         timestamptz   NOT NULL,
    created_at          timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_pt_type CHECK (type IN ('AUTHORIZATION', 'CAPTURE', 'FAILURE', 'CASH_COLLECTION')),
    CONSTRAINT ck_pt_status CHECK (status IN ('SUCCESS', 'FAILED', 'PENDING')),
    CONSTRAINT ck_pt_amount CHECK (amount >= 0),
    CONSTRAINT ck_pt_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_pt_source CHECK (source IN ('CHECKOUT_CALLBACK', 'WEBHOOK', 'RECONCILIATION', 'STAFF')),
    -- A checkout callback is only trusted after the signature has been verified on the server.
    CONSTRAINT ck_pt_callback_verified CHECK (source <> 'CHECKOUT_CALLBACK' OR signature_verified)
);
-- The same Razorpay payment event (e.g. capture of pay_XXX) is recorded only once.
CREATE UNIQUE INDEX ux_pt_razorpay_payment_type ON payment_transactions (razorpay_payment_id, type)
    WHERE razorpay_payment_id IS NOT NULL;
CREATE INDEX ix_pt_payment ON payment_transactions (payment_id, occurred_at);

CREATE TABLE refunds
(
    id                   uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    payment_id           uuid          NOT NULL REFERENCES payments (id) ON DELETE RESTRICT,
    amount               numeric(12, 2) NOT NULL,
    currency             varchar(3)    NOT NULL DEFAULT 'INR',
    status               varchar(20)   NOT NULL,
    reason               varchar(300)  NOT NULL,
    razorpay_refund_id   varchar(64),
    idempotency_key      varchar(64)   NOT NULL,
    initiated_by_user_id uuid          REFERENCES users (id) ON DELETE SET NULL,
    processed_at         timestamptz,
    failure_reason       varchar(300),
    created_at           timestamptz   NOT NULL DEFAULT now(),
    updated_at           timestamptz   NOT NULL DEFAULT now(),
    version              bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ux_refunds_razorpay UNIQUE (razorpay_refund_id),
    CONSTRAINT ux_refunds_idempotency UNIQUE (idempotency_key),
    CONSTRAINT ck_refunds_amount CHECK (amount > 0),
    CONSTRAINT ck_refunds_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_refunds_status CHECK (status IN ('PENDING', 'PROCESSED', 'FAILED'))
);
CREATE INDEX ix_refunds_payment ON refunds (payment_id);
CREATE TRIGGER trg_refunds_updated_at BEFORE UPDATE ON refunds FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Refund total (PENDING + PROCESSED) must not exceed the payment amount. The payment row is
-- locked so two concurrent refunds cannot both pass the check.
CREATE OR REPLACE FUNCTION check_refund_total() RETURNS trigger
    LANGUAGE plpgsql AS
$$
DECLARE
    paid     numeric(12, 2);
    refunded numeric(12, 2);
BEGIN
    SELECT amount INTO paid FROM payments WHERE id = NEW.payment_id FOR UPDATE;
    SELECT coalesce(sum(amount), 0) INTO refunded
    FROM refunds
    WHERE payment_id = NEW.payment_id
      AND status IN ('PENDING', 'PROCESSED');
    IF refunded > paid THEN
        RAISE EXCEPTION 'Refund total % exceeds payment amount % for payment %', refunded, paid, NEW.payment_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_refunds_total';
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER trg_refunds_total
    AFTER INSERT OR UPDATE OF amount, status ON refunds
    FOR EACH ROW EXECUTE FUNCTION check_refund_total();

-- ------------------------------------------------------------------ webhook idempotency
CREATE TABLE payment_webhook_events
(
    id                  uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    provider            varchar(20) NOT NULL,
    event_id            varchar(100) NOT NULL,
    event_type          varchar(100) NOT NULL,
    signature_valid     boolean     NOT NULL,
    payload             jsonb       NOT NULL,
    payload_sha256      varchar(64) NOT NULL,
    status              varchar(20) NOT NULL DEFAULT 'RECEIVED',
    processing_attempts integer     NOT NULL DEFAULT 0,
    last_error          varchar(1000),
    payment_id          uuid REFERENCES payments (id) ON DELETE SET NULL,
    received_at         timestamptz NOT NULL DEFAULT now(),
    processed_at        timestamptz,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    version             bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_pwe_provider_event UNIQUE (provider, event_id),
    CONSTRAINT ck_pwe_provider CHECK (provider IN ('RAZORPAY')),
    CONSTRAINT ck_pwe_status CHECK (status IN ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED')),
    CONSTRAINT ck_pwe_sha CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_pwe_attempts CHECK (processing_attempts >= 0),
    -- Events with an invalid signature are stored for investigation but never processed.
    CONSTRAINT ck_pwe_invalid_not_processed CHECK (signature_valid OR status <> 'PROCESSED')
);
CREATE INDEX ix_pwe_status ON payment_webhook_events (status, received_at);
CREATE TRIGGER trg_pwe_updated_at BEFORE UPDATE ON payment_webhook_events FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ order "paid" guard
CREATE OR REPLACE FUNCTION check_order_paid_has_payment() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    IF NEW.payment_status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') AND NOT EXISTS (
        SELECT 1 FROM payments p
        WHERE p.order_id = NEW.id
          AND p.status IN ('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED')) THEN
        RAISE EXCEPTION 'Order % cannot be marked % without a captured payment', NEW.id, NEW.payment_status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_orders_paid_requires_payment';
    END IF;
    RETURN NULL;
END;
$$;
-- Deferred to commit, so the payment and the order can be updated in either order
-- inside one transaction.
CREATE CONSTRAINT TRIGGER trg_orders_paid_requires_payment
    AFTER INSERT OR UPDATE OF payment_status ON orders
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_order_paid_has_payment();

-- ------------------------------------------------------------------ party hall booking payments
CREATE TABLE booking_payments
(
    id                    uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    party_hall_booking_id uuid          NOT NULL REFERENCES party_hall_bookings (id) ON DELETE RESTRICT,
    payment_id            uuid          REFERENCES payments (id) ON DELETE RESTRICT,
    kind                  varchar(20)   NOT NULL,
    method                varchar(20)   NOT NULL,
    status                varchar(20)   NOT NULL,
    amount                numeric(12, 2) NOT NULL,
    currency              varchar(3)    NOT NULL DEFAULT 'INR',
    reference             varchar(100),
    received_at           timestamptz,
    recorded_by_user_id   uuid          REFERENCES users (id) ON DELETE SET NULL,
    note                  varchar(300),
    voided_at             timestamptz,
    void_reason           varchar(300),
    created_at            timestamptz   NOT NULL DEFAULT now(),
    updated_at            timestamptz   NOT NULL DEFAULT now(),
    version               bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ux_booking_payments_payment UNIQUE (payment_id),
    CONSTRAINT ck_bp_kind CHECK (kind IN ('ADVANCE', 'BALANCE')),
    CONSTRAINT ck_bp_method CHECK (method IN ('CASH', 'UPI_MANUAL', 'BANK_TRANSFER', 'CARD_AT_COUNTER', 'RAZORPAY')),
    CONSTRAINT ck_bp_status CHECK (status IN ('PENDING', 'RECEIVED', 'FAILED', 'VOIDED')),
    CONSTRAINT ck_bp_amount CHECK (amount > 0),
    CONSTRAINT ck_bp_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_bp_razorpay_link CHECK ((method = 'RAZORPAY') = (payment_id IS NOT NULL)),
    -- Manually recorded money must say who recorded it and when it was received.
    CONSTRAINT ck_bp_manual_received CHECK (method = 'RAZORPAY' OR status <> 'RECEIVED'
        OR (recorded_by_user_id IS NOT NULL AND received_at IS NOT NULL)),
    CONSTRAINT ck_bp_voided CHECK ((status = 'VOIDED') = (voided_at IS NOT NULL))
);
CREATE INDEX ix_bp_booking ON booking_payments (party_hall_booking_id);
CREATE UNIQUE INDEX ux_bp_reference ON booking_payments (method, reference)
    WHERE reference IS NOT NULL AND status <> 'VOIDED';
CREATE TRIGGER trg_booking_payments_updated_at BEFORE UPDATE ON booking_payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Keeps party_hall_bookings.advance_paid_amount equal to the sum of RECEIVED payments.
CREATE OR REPLACE FUNCTION sync_hall_advance_paid() RETURNS trigger
    LANGUAGE plpgsql AS
$$
DECLARE
    target uuid := coalesce(NEW.party_hall_booking_id, OLD.party_hall_booking_id);
BEGIN
    UPDATE party_hall_bookings b
    SET advance_paid_amount = (SELECT coalesce(sum(amount), 0)
                               FROM booking_payments
                               WHERE party_hall_booking_id = target
                                 AND status = 'RECEIVED')
    WHERE b.id = target;
    RETURN NULL;
END;
$$;
CREATE TRIGGER trg_bp_sync_advance
    AFTER INSERT OR UPDATE OR DELETE ON booking_payments
    FOR EACH ROW EXECUTE FUNCTION sync_hall_advance_paid();
