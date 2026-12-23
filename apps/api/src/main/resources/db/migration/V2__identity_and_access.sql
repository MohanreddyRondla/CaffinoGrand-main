-- =====================================================================================
-- V2: identity and access: users, roles, permissions, customers, staff, OTP codes.
-- Conventions (apply to all later migrations):
--   * UUID primary keys (gen_random_uuid()).
--   * timestamptz for every point in time (stored in UTC).
--   * Status and type values are varchar plus CHECK constraints, not PostgreSQL enum types,
--     so adding a value later is a simple, non-blocking migration.
--   * Mutable tables have created_at, updated_at and an optimistic-lock "version" column.
--     Append-only tables (history, audit) have only created_at.
-- =====================================================================================

-- Keeps updated_at correct for raw SQL updates too (JPA also sets it).
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------ users
-- One login identity. Customers log in with a verified mobile number (OTP).
-- Staff log in with email + password (BCrypt hash, never plaintext).
CREATE TABLE users
(
    id                   uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    user_type            varchar(20) NOT NULL,
    status               varchar(20) NOT NULL DEFAULT 'ACTIVE',
    phone_e164           varchar(16),
    phone_verified_at    timestamptz,
    email                citext,
    email_verified_at    timestamptz,
    password_hash        varchar(255),
    password_changed_at  timestamptz,
    failed_login_count   integer     NOT NULL DEFAULT 0,
    locked_until         timestamptz,
    last_login_at        timestamptz,
    deleted_at           timestamptz,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    version              bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ck_users_type CHECK (user_type IN ('CUSTOMER', 'STAFF')),
    CONSTRAINT ck_users_status CHECK (status IN ('ACTIVE', 'DISABLED', 'LOCKED')),
    CONSTRAINT ck_users_phone_format CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT ck_users_failed_logins CHECK (failed_login_count >= 0),
    -- Customers must have a phone number; staff must have an email (unless anonymised).
    CONSTRAINT ck_users_customer_phone CHECK (user_type <> 'CUSTOMER' OR phone_e164 IS NOT NULL OR deleted_at IS NOT NULL),
    CONSTRAINT ck_users_staff_email CHECK (user_type <> 'STAFF' OR email IS NOT NULL OR deleted_at IS NOT NULL),
    -- Password hashes must carry an encoder prefix such as {bcrypt}; this blocks plaintext storage.
    CONSTRAINT ck_users_password_hash CHECK (password_hash IS NULL OR password_hash ~ '^\{[a-z0-9]+\}.{20,}$')
);
CREATE UNIQUE INDEX ux_users_phone ON users (phone_e164) WHERE phone_e164 IS NOT NULL;
CREATE UNIQUE INDEX ux_users_email ON users (email) WHERE email IS NOT NULL;
CREATE INDEX ix_users_type_status ON users (user_type, status);
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ roles / permissions
CREATE TABLE roles
(
    id          uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    code        varchar(50)  NOT NULL,
    name        varchar(100) NOT NULL,
    description varchar(500),
    system_role boolean      NOT NULL DEFAULT false,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    version     bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_roles_code UNIQUE (code),
    CONSTRAINT ck_roles_code CHECK (code ~ '^[A-Z][A-Z0-9_]*$')
);
CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON roles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE permissions
(
    id          uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    code        varchar(100) NOT NULL,
    module      varchar(50)  NOT NULL,
    description varchar(500),
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    version     bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_permissions_code UNIQUE (code),
    CONSTRAINT ck_permissions_code CHECK (code ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$')
);
CREATE TRIGGER trg_permissions_updated_at BEFORE UPDATE ON permissions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE user_roles
(
    id                  uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    user_id             uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role_id             uuid        NOT NULL REFERENCES roles (id) ON DELETE RESTRICT,
    assigned_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_user_roles UNIQUE (user_id, role_id)
);
CREATE INDEX ix_user_roles_role ON user_roles (role_id);

CREATE TABLE role_permissions
(
    id            uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    role_id       uuid        NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
    permission_id uuid        NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ux_role_permissions UNIQUE (role_id, permission_id)
);
CREATE INDEX ix_role_permissions_permission ON role_permissions (permission_id);

-- ------------------------------------------------------------------ customers
CREATE TABLE customers
(
    id                  uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    user_id             uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    full_name           varchar(120),
    email               citext,
    vehicle_number      varchar(20),
    vehicle_description varchar(100),
    terms_accepted_at   timestamptz,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    version             bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_customers_user UNIQUE (user_id)
);
CREATE INDEX ix_customers_name ON customers (lower(full_name));
CREATE TRIGGER trg_customers_updated_at BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE customer_addresses
(
    id          uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    customer_id uuid         NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    label       varchar(40),
    line1       varchar(200) NOT NULL,
    line2       varchar(200),
    landmark    varchar(120),
    city        varchar(80)  NOT NULL,
    state       varchar(80)  NOT NULL,
    postal_code varchar(10)  NOT NULL,
    latitude    numeric(9, 6),
    longitude   numeric(9, 6),
    is_default  boolean      NOT NULL DEFAULT false,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    version     bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ck_customer_addresses_postal CHECK (postal_code ~ '^[1-9][0-9]{5}$'),
    CONSTRAINT ck_customer_addresses_lat CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_customer_addresses_lng CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);
CREATE INDEX ix_customer_addresses_customer ON customer_addresses (customer_id);
-- At most one default address per customer.
CREATE UNIQUE INDEX ux_customer_addresses_default ON customer_addresses (customer_id) WHERE is_default;
CREATE TRIGGER trg_customer_addresses_updated_at BEFORE UPDATE ON customer_addresses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE customer_notification_preferences
(
    id                 uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    customer_id        uuid        NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    channel            varchar(20) NOT NULL,
    category           varchar(30) NOT NULL,
    enabled            boolean     NOT NULL,
    consent_updated_at timestamptz NOT NULL DEFAULT now(),
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    version            bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_customer_notification_pref UNIQUE (customer_id, channel, category),
    CONSTRAINT ck_cnp_channel CHECK (channel IN ('SMS', 'WHATSAPP', 'EMAIL')),
    CONSTRAINT ck_cnp_category CHECK (category IN ('ORDER_UPDATES', 'BOOKING_UPDATES', 'MARKETING'))
);
CREATE TRIGGER trg_cnp_updated_at BEFORE UPDATE ON customer_notification_preferences FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ staff
CREATE TABLE staff
(
    id            uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    user_id       uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    display_name  varchar(120) NOT NULL,
    job_title     varchar(80),
    employee_code varchar(30),
    active        boolean      NOT NULL DEFAULT true,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    updated_at    timestamptz  NOT NULL DEFAULT now(),
    version       bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_staff_user UNIQUE (user_id),
    CONSTRAINT ux_staff_employee_code UNIQUE (employee_code)
);
CREATE TRIGGER trg_staff_updated_at BEFORE UPDATE ON staff FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ OTP / verification codes
-- Only an HMAC-SHA256 hash of the code is stored (keyed with a server secret), never the code.
CREATE TABLE verification_codes
(
    id             uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    phone_e164     varchar(16) NOT NULL,
    purpose        varchar(20) NOT NULL,
    channel        varchar(20) NOT NULL,
    code_hash      varchar(128) NOT NULL,
    expires_at     timestamptz NOT NULL,
    attempt_count  integer     NOT NULL DEFAULT 0,
    max_attempts   integer     NOT NULL,
    consumed_at    timestamptz,
    invalidated_at timestamptz,
    request_ip     varchar(45),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    version        bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ck_vc_phone_format CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT ck_vc_purpose CHECK (purpose IN ('LOGIN', 'PHONE_CHANGE')),
    CONSTRAINT ck_vc_channel CHECK (channel IN ('SMS', 'WHATSAPP')),
    CONSTRAINT ck_vc_hash CHECK (code_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_vc_expiry CHECK (expires_at > created_at),
    CONSTRAINT ck_vc_attempts CHECK (max_attempts > 0 AND attempt_count >= 0 AND attempt_count <= max_attempts)
);
-- Only one live code per phone and purpose: issuing a new code must invalidate the old one.
CREATE UNIQUE INDEX ux_vc_one_active ON verification_codes (phone_e164, purpose)
    WHERE consumed_at IS NULL AND invalidated_at IS NULL;
-- Used for rate limiting ("n codes per phone per hour") and cleanup.
CREATE INDEX ix_vc_phone_created ON verification_codes (phone_e164, created_at DESC);
CREATE INDEX ix_vc_expires ON verification_codes (expires_at);
CREATE TRIGGER trg_vc_updated_at BEFORE UPDATE ON verification_codes FOR EACH ROW EXECUTE FUNCTION set_updated_at();
