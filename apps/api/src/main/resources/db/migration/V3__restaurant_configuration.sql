-- =====================================================================================
-- V3: restaurant configuration: settings, business hours, tables, party hall.
-- Any value the owner has not supplied yet is NULL. The application must treat NULL as
-- "not configured" (for example, refuse online orders while the GST rate is unset)
-- rather than guess a default.
-- =====================================================================================

CREATE TABLE restaurant_settings
(
    id                              uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    -- Singleton guard: the unique index below allows exactly one row.
    singleton                       boolean      NOT NULL DEFAULT true,

    -- Restaurant details
    name                            varchar(120) NOT NULL,
    legal_name                      varchar(200),
    gstin                           varchar(15),
    address_line1                   varchar(200),
    address_line2                   varchar(200),
    city                            varchar(80),
    state                           varchar(80),
    postal_code                     varchar(10),
    country_code                    varchar(2)   NOT NULL DEFAULT 'IN',
    latitude                        numeric(9, 6),
    longitude                       numeric(9, 6),
    phone_e164                      varchar(16),
    whatsapp_e164                   varchar(16),
    email                           citext,
    timezone                        varchar(50)  NOT NULL DEFAULT 'Asia/Kolkata',
    currency                        varchar(3)   NOT NULL DEFAULT 'INR',

    -- Ordering and pickup
    accepting_orders                boolean      NOT NULL DEFAULT false,
    self_pickup_enabled             boolean      NOT NULL DEFAULT true,
    drive_in_enabled                boolean      NOT NULL DEFAULT true,
    delivery_enabled                boolean      NOT NULL DEFAULT false,
    online_payment_enabled          boolean      NOT NULL DEFAULT true,
    pay_at_pickup_enabled           boolean      NOT NULL DEFAULT true,
    cod_enabled                     boolean      NOT NULL DEFAULT false,
    default_prep_time_minutes       integer,
    pickup_slot_interval_minutes    integer,
    max_schedule_days_ahead         integer,
    min_order_amount                numeric(12, 2),

    -- Tax and charges
    tax_rate_percent                numeric(5, 2),
    prices_include_tax              boolean,
    packaging_charge_type           varchar(20),
    packaging_charge_value          numeric(12, 2),

    -- Table booking
    table_booking_enabled           boolean      NOT NULL DEFAULT true,
    table_booking_duration_minutes  integer,
    table_turnover_buffer_minutes   integer,
    booking_grace_period_minutes    integer,
    booking_advance_days            integer,
    max_guests_per_booking          integer,
    approval_required_above_guests  integer,
    table_cancellation_cutoff_minutes integer,
    table_cancellation_policy       text,

    -- Party hall
    hall_advance_type               varchar(20),
    hall_advance_value              numeric(12, 2),
    hall_min_notice_days            integer,
    hall_cancellation_policy        text,

    -- Policies (shown on the website; content from the owner)
    refund_policy                   text,
    terms_text                      text,
    privacy_policy                  text,

    created_at                      timestamptz  NOT NULL DEFAULT now(),
    updated_at                      timestamptz  NOT NULL DEFAULT now(),
    version                         bigint       NOT NULL DEFAULT 0,

    CONSTRAINT ck_rs_singleton CHECK (singleton),
    CONSTRAINT ck_rs_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_rs_country CHECK (country_code ~ '^[A-Z]{2}$'),
    CONSTRAINT ck_rs_gstin CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
    CONSTRAINT ck_rs_phone CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT ck_rs_whatsapp CHECK (whatsapp_e164 IS NULL OR whatsapp_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT ck_rs_tax CHECK (tax_rate_percent IS NULL OR tax_rate_percent BETWEEN 0 AND 100),
    CONSTRAINT ck_rs_packaging_type CHECK (packaging_charge_type IS NULL OR packaging_charge_type IN ('NONE', 'FLAT_PER_ORDER', 'PER_ITEM')),
    CONSTRAINT ck_rs_packaging_value CHECK (packaging_charge_value IS NULL OR packaging_charge_value >= 0),
    CONSTRAINT ck_rs_hall_advance_type CHECK (hall_advance_type IS NULL OR hall_advance_type IN ('PERCENT', 'FIXED')),
    CONSTRAINT ck_rs_hall_advance_value CHECK (hall_advance_value IS NULL OR hall_advance_value >= 0),
    CONSTRAINT ck_rs_hall_advance_percent CHECK (hall_advance_type IS DISTINCT FROM 'PERCENT' OR hall_advance_value <= 100),
    CONSTRAINT ck_rs_min_order CHECK (min_order_amount IS NULL OR min_order_amount >= 0),
    CONSTRAINT ck_rs_positive_ints CHECK (
        (default_prep_time_minutes IS NULL OR default_prep_time_minutes > 0) AND
        (pickup_slot_interval_minutes IS NULL OR pickup_slot_interval_minutes > 0) AND
        (max_schedule_days_ahead IS NULL OR max_schedule_days_ahead >= 0) AND
        (table_booking_duration_minutes IS NULL OR table_booking_duration_minutes > 0) AND
        (table_turnover_buffer_minutes IS NULL OR table_turnover_buffer_minutes >= 0) AND
        (booking_grace_period_minutes IS NULL OR booking_grace_period_minutes >= 0) AND
        (booking_advance_days IS NULL OR booking_advance_days >= 0) AND
        (max_guests_per_booking IS NULL OR max_guests_per_booking > 0) AND
        (approval_required_above_guests IS NULL OR approval_required_above_guests > 0) AND
        (table_cancellation_cutoff_minutes IS NULL OR table_cancellation_cutoff_minutes >= 0) AND
        (hall_min_notice_days IS NULL OR hall_min_notice_days >= 0))
);
CREATE UNIQUE INDEX ux_restaurant_settings_singleton ON restaurant_settings (singleton);
CREATE TRIGGER trg_restaurant_settings_updated_at BEFORE UPDATE ON restaurant_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ business hours
-- One row per opening window. Several windows per day are allowed (e.g. lunch and dinner).
-- day_of_week follows ISO-8601: 1 = Monday ... 7 = Sunday.
CREATE TABLE business_hours
(
    id                uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    service           varchar(20) NOT NULL,
    day_of_week       integer     NOT NULL,
    opens_at          time        NOT NULL,
    closes_at         time        NOT NULL,
    closes_next_day   boolean     NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    version           bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ck_bh_service CHECK (service IN ('RESTAURANT', 'ORDERING', 'TABLE_BOOKING', 'PARTY_HALL')),
    CONSTRAINT ck_bh_day CHECK (day_of_week BETWEEN 1 AND 7),
    CONSTRAINT ck_bh_window CHECK (closes_next_day OR closes_at > opens_at),
    CONSTRAINT ux_bh_window UNIQUE (service, day_of_week, opens_at)
);
CREATE TRIGGER trg_business_hours_updated_at BEFORE UPDATE ON business_hours FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ restaurant tables
CREATE TABLE restaurant_tables
(
    id           uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    code         varchar(20) NOT NULL,
    seating_area varchar(60),
    min_capacity integer     NOT NULL DEFAULT 1,
    max_capacity integer     NOT NULL,
    combinable   boolean     NOT NULL DEFAULT false,
    active       boolean     NOT NULL DEFAULT true,
    sort_order   integer     NOT NULL DEFAULT 0,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    version      bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_restaurant_tables_code UNIQUE (code),
    CONSTRAINT ck_rt_capacity CHECK (min_capacity > 0 AND max_capacity >= min_capacity)
);
CREATE INDEX ix_restaurant_tables_active ON restaurant_tables (active, seating_area);
CREATE TRIGGER trg_restaurant_tables_updated_at BEFORE UPDATE ON restaurant_tables FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ party hall
CREATE TABLE party_halls
(
    id                     uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    name                   varchar(120) NOT NULL,
    description            text,
    min_guests             integer,
    max_guests             integer,
    base_price             numeric(12, 2),
    price_per_person       numeric(12, 2),
    currency               varchar(3)   NOT NULL DEFAULT 'INR',
    active                 boolean      NOT NULL DEFAULT true,
    created_at             timestamptz  NOT NULL DEFAULT now(),
    updated_at             timestamptz  NOT NULL DEFAULT now(),
    version                bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_party_halls_name UNIQUE (name),
    CONSTRAINT ck_ph_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_ph_guests CHECK ((min_guests IS NULL OR min_guests > 0) AND
                                   (max_guests IS NULL OR max_guests > 0) AND
                                   (min_guests IS NULL OR max_guests IS NULL OR max_guests >= min_guests)),
    CONSTRAINT ck_ph_prices CHECK ((base_price IS NULL OR base_price >= 0) AND (price_per_person IS NULL OR price_per_person >= 0))
);
CREATE TRIGGER trg_party_halls_updated_at BEFORE UPDATE ON party_halls FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Packages shown on the Party Hall page ("[Package 1] ₹ [Price] / person, Min. [n] guests").
CREATE TABLE party_hall_packages
(
    id               uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    party_hall_id    uuid         NOT NULL REFERENCES party_halls (id) ON DELETE CASCADE,
    name             varchar(120) NOT NULL,
    description      text,
    inclusions       text,
    price_per_person numeric(12, 2),
    min_guests       integer,
    currency         varchar(3)   NOT NULL DEFAULT 'INR',
    active           boolean      NOT NULL DEFAULT true,
    sort_order       integer      NOT NULL DEFAULT 0,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    updated_at       timestamptz  NOT NULL DEFAULT now(),
    version          bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_php_name UNIQUE (party_hall_id, name),
    CONSTRAINT ck_php_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_php_price CHECK (price_per_person IS NULL OR price_per_person >= 0),
    CONSTRAINT ck_php_guests CHECK (min_guests IS NULL OR min_guests > 0)
);
CREATE TRIGGER trg_party_hall_packages_updated_at BEFORE UPDATE ON party_hall_packages FOR EACH ROW EXECUTE FUNCTION set_updated_at();
