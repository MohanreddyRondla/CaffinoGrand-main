-- =====================================================================================
-- V6: reservations: table bookings (hybrid: instant or approval) and party hall bookings.
--
-- DOUBLE-BOOKING PROTECTION (enforced by PostgreSQL, not only by the application):
--
-- Table bookings
--   Statuses that BLOCK a table:   CONFIRMED, SEATED
--   Non-blocking statuses:         PENDING_APPROVAL, COMPLETED, CANCELLED, DECLINED, NO_SHOW
--   A booking may use several tables (table_booking_tables). Each allocation row carries a
--   copy of the booking's status and time window, kept identical by a composite foreign
--   key with ON UPDATE CASCADE. The EXCLUDE constraint therefore re-checks overlaps
--   whenever a booking is confirmed or moved, and frees the table the moment the booking
--   is cancelled, declined, completed or marked no-show.
--   The blocked window is [starts_at, ends_at): the end is exclusive, so back-to-back
--   bookings (19:00–21:00 and 21:00–23:00) are allowed. The application sets ends_at to
--   start + table_booking_duration_minutes + table_turnover_buffer_minutes.
--
-- Party hall bookings
--   Statuses that BLOCK the hall:  APPROVED, CONFIRMED, COMPLETED
--   Non-blocking statuses:         REQUESTED, QUOTED, REJECTED, CANCELLED, EXPIRED
--   Several enquiries may be open for the same date; only one can be approved.
-- =====================================================================================

CREATE SEQUENCE table_booking_number_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE table_bookings
(
    id                   uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    booking_number       bigint       NOT NULL DEFAULT nextval('table_booking_number_seq'),
    customer_id          uuid         REFERENCES customers (id) ON DELETE SET NULL,
    guest_name           varchar(120) NOT NULL,
    guest_phone_e164     varchar(16)  NOT NULL,
    party_size           integer      NOT NULL,
    starts_at            timestamptz  NOT NULL,
    ends_at              timestamptz  NOT NULL,
    status               varchar(20)  NOT NULL,
    source               varchar(20)  NOT NULL,
    requires_approval    boolean      NOT NULL DEFAULT false,
    seating_preference   varchar(60),
    occasion             varchar(60),
    special_request      varchar(300),
    approved_at          timestamptz,
    approved_by_user_id  uuid         REFERENCES users (id) ON DELETE SET NULL,
    declined_reason      varchar(300),
    seated_at            timestamptz,
    completed_at         timestamptz,
    cancelled_at         timestamptz,
    cancellation_reason  varchar(300),
    created_by_user_id   uuid         REFERENCES users (id) ON DELETE SET NULL,
    created_at           timestamptz  NOT NULL DEFAULT now(),
    updated_at           timestamptz  NOT NULL DEFAULT now(),
    version              bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_table_bookings_number UNIQUE (booking_number),
    -- Target of the composite FK from table_booking_tables.
    CONSTRAINT ux_table_bookings_sync_key UNIQUE (id, status, starts_at, ends_at),
    CONSTRAINT ck_tb_phone CHECK (guest_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT ck_tb_party_size CHECK (party_size > 0),
    CONSTRAINT ck_tb_window CHECK (ends_at > starts_at),
    CONSTRAINT ck_tb_status CHECK (status IN ('PENDING_APPROVAL', 'CONFIRMED', 'SEATED', 'COMPLETED',
                                              'CANCELLED', 'DECLINED', 'NO_SHOW')),
    CONSTRAINT ck_tb_source CHECK (source IN ('ONLINE', 'PHONE', 'WALK_IN')),
    CONSTRAINT ck_tb_cancelled CHECK (status <> 'CANCELLED' OR cancelled_at IS NOT NULL)
);
-- The same guest cannot hold two active bookings starting at the same time (double submit).
CREATE UNIQUE INDEX ux_tb_no_duplicate_active ON table_bookings (guest_phone_e164, starts_at)
    WHERE status IN ('PENDING_APPROVAL', 'CONFIRMED', 'SEATED');
CREATE INDEX ix_tb_starts ON table_bookings (starts_at);
CREATE INDEX ix_tb_status_starts ON table_bookings (status, starts_at);
CREATE INDEX ix_tb_customer ON table_bookings (customer_id, starts_at DESC);
CREATE TRIGGER trg_table_bookings_updated_at BEFORE UPDATE ON table_bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE table_booking_tables
(
    id             uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    booking_id     uuid        NOT NULL,
    table_id       uuid        NOT NULL REFERENCES restaurant_tables (id) ON DELETE RESTRICT,
    -- Synchronised copies of the booking (see composite FK below). Never set them independently.
    booking_status varchar(20) NOT NULL,
    starts_at      timestamptz NOT NULL,
    ends_at        timestamptz NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_tbt_booking_sync FOREIGN KEY (booking_id, booking_status, starts_at, ends_at)
        REFERENCES table_bookings (id, status, starts_at, ends_at) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ux_tbt_booking_table UNIQUE (booking_id, table_id),
    CONSTRAINT ex_tbt_no_overlap EXCLUDE USING gist (
        table_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
        ) WHERE (booking_status IN ('CONFIRMED', 'SEATED'))
);
CREATE INDEX ix_tbt_booking ON table_booking_tables (booking_id);
CREATE INDEX ix_tbt_table_window ON table_booking_tables (table_id, starts_at);

-- Append-only.
CREATE TABLE table_booking_history
(
    id                 uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    booking_id         uuid        NOT NULL REFERENCES table_bookings (id) ON DELETE CASCADE,
    from_status        varchar(20),
    to_status          varchar(20) NOT NULL,
    actor_type         varchar(20) NOT NULL,
    changed_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
    note               varchar(300),
    created_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_tbh_actor CHECK (actor_type IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
    CONSTRAINT ck_tbh_to_status CHECK (to_status IN ('PENDING_APPROVAL', 'CONFIRMED', 'SEATED', 'COMPLETED',
                                                     'CANCELLED', 'DECLINED', 'NO_SHOW'))
);
CREATE INDEX ix_tbh_booking ON table_booking_history (booking_id, created_at);

-- ------------------------------------------------------------------ party hall
CREATE SEQUENCE party_hall_enquiry_number_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE party_hall_bookings
(
    id                      uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    enquiry_number          bigint        NOT NULL DEFAULT nextval('party_hall_enquiry_number_seq'),
    party_hall_id           uuid          NOT NULL REFERENCES party_halls (id) ON DELETE RESTRICT,
    package_id              uuid          REFERENCES party_hall_packages (id) ON DELETE SET NULL,
    customer_id             uuid          REFERENCES customers (id) ON DELETE SET NULL,
    contact_name            varchar(120)  NOT NULL,
    contact_phone_e164      varchar(16)   NOT NULL,
    contact_email           citext,
    event_type              varchar(20)   NOT NULL,
    event_date              date          NOT NULL,
    slot_label              varchar(60),
    -- Exact window; required once the booking blocks the hall.
    starts_at               timestamptz,
    ends_at                 timestamptz,
    guest_count             integer       NOT NULL,
    budget_per_person       numeric(12, 2),
    requirements            text,
    internal_note           text,
    status                  varchar(20)   NOT NULL,
    source                  varchar(20)   NOT NULL,
    currency                varchar(3)    NOT NULL DEFAULT 'INR',
    quoted_amount           numeric(12, 2),
    advance_required_amount numeric(12, 2),
    advance_paid_amount     numeric(12, 2) NOT NULL DEFAULT 0,
    quotation_sent_at       timestamptz,
    approved_at             timestamptz,
    approved_by_user_id     uuid          REFERENCES users (id) ON DELETE SET NULL,
    confirmed_at            timestamptz,
    rejected_reason         varchar(300),
    cancelled_at            timestamptz,
    cancellation_reason     varchar(300),
    created_at              timestamptz   NOT NULL DEFAULT now(),
    updated_at              timestamptz   NOT NULL DEFAULT now(),
    version                 bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ux_phb_enquiry_number UNIQUE (enquiry_number),
    CONSTRAINT ck_phb_phone CHECK (contact_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT ck_phb_event_type CHECK (event_type IN ('BIRTHDAY', 'ANNIVERSARY', 'CORPORATE', 'FAMILY_FUNCTION', 'OTHER')),
    CONSTRAINT ck_phb_status CHECK (status IN ('REQUESTED', 'QUOTED', 'APPROVED', 'CONFIRMED', 'COMPLETED',
                                               'REJECTED', 'CANCELLED', 'EXPIRED')),
    CONSTRAINT ck_phb_source CHECK (source IN ('ONLINE', 'PHONE', 'WALK_IN')),
    CONSTRAINT ck_phb_guests CHECK (guest_count > 0),
    CONSTRAINT ck_phb_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_phb_window CHECK ((starts_at IS NULL AND ends_at IS NULL) OR (starts_at IS NOT NULL AND ends_at > starts_at)),
    -- A blocking booking must have an exact window (a NULL bound would mean "infinite").
    CONSTRAINT ck_phb_blocking_needs_window CHECK (status NOT IN ('APPROVED', 'CONFIRMED', 'COMPLETED') OR starts_at IS NOT NULL),
    CONSTRAINT ck_phb_amounts CHECK ((budget_per_person IS NULL OR budget_per_person >= 0) AND
                                     (quoted_amount IS NULL OR quoted_amount >= 0) AND
                                     (advance_required_amount IS NULL OR advance_required_amount >= 0) AND
                                     advance_paid_amount >= 0),
    CONSTRAINT ck_phb_cancelled CHECK (status <> 'CANCELLED' OR cancelled_at IS NOT NULL),
    CONSTRAINT ex_phb_no_overlap EXCLUDE USING gist (
        party_hall_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
        ) WHERE (status IN ('APPROVED', 'CONFIRMED', 'COMPLETED'))
);
CREATE INDEX ix_phb_hall_date ON party_hall_bookings (party_hall_id, event_date);
CREATE INDEX ix_phb_status ON party_hall_bookings (status, event_date);
CREATE INDEX ix_phb_customer ON party_hall_bookings (customer_id);
CREATE INDEX ix_phb_phone ON party_hall_bookings (contact_phone_e164);
CREATE TRIGGER trg_party_hall_bookings_updated_at BEFORE UPDATE ON party_hall_bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Append-only.
CREATE TABLE party_hall_booking_history
(
    id                 uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    booking_id         uuid        NOT NULL REFERENCES party_hall_bookings (id) ON DELETE CASCADE,
    from_status        varchar(20),
    to_status          varchar(20) NOT NULL,
    actor_type         varchar(20) NOT NULL,
    changed_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
    note               varchar(300),
    created_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_phbh_actor CHECK (actor_type IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
    CONSTRAINT ck_phbh_to_status CHECK (to_status IN ('REQUESTED', 'QUOTED', 'APPROVED', 'CONFIRMED', 'COMPLETED',
                                                      'REJECTED', 'CANCELLED', 'EXPIRED'))
);
CREATE INDEX ix_phbh_booking ON party_hall_booking_history (booking_id, created_at);
