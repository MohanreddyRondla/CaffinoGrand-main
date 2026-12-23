-- =====================================================================================
-- V4: menu: categories, items, customisations (portions / add-ons), availability windows.
-- No menu data is seeded. Items and prices are entered by the owner in the admin.
-- =====================================================================================

CREATE TABLE food_categories
(
    id          uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    name        varchar(80)  NOT NULL,
    slug        varchar(100) NOT NULL,
    description varchar(500),
    image_url   varchar(500),
    sort_order  integer      NOT NULL DEFAULT 0,
    active      boolean      NOT NULL DEFAULT true,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    version     bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_food_categories_slug UNIQUE (slug),
    CONSTRAINT ck_fc_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
CREATE UNIQUE INDEX ux_food_categories_name ON food_categories (lower(name));
CREATE INDEX ix_food_categories_sort ON food_categories (active, sort_order);
CREATE TRIGGER trg_food_categories_updated_at BEFORE UPDATE ON food_categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE menu_items
(
    id                uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    category_id       uuid         NOT NULL REFERENCES food_categories (id) ON DELETE RESTRICT,
    name              varchar(120) NOT NULL,
    slug              varchar(140) NOT NULL,
    description       varchar(500),
    image_url         varchar(500),
    diet_type         varchar(10)  NOT NULL,
    base_price        numeric(12, 2) NOT NULL,
    currency          varchar(3)   NOT NULL DEFAULT 'INR',
    prep_time_minutes integer,
    available         boolean      NOT NULL DEFAULT true,
    featured          boolean      NOT NULL DEFAULT false,
    sort_order        integer      NOT NULL DEFAULT 0,
    -- Items are archived, never deleted, because past orders reference them.
    archived_at       timestamptz,
    created_at        timestamptz  NOT NULL DEFAULT now(),
    updated_at        timestamptz  NOT NULL DEFAULT now(),
    version           bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ux_menu_items_slug UNIQUE (slug),
    CONSTRAINT ck_mi_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT ck_mi_diet CHECK (diet_type IN ('VEG', 'NON_VEG', 'EGG')),
    CONSTRAINT ck_mi_price CHECK (base_price >= 0),
    CONSTRAINT ck_mi_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_mi_prep CHECK (prep_time_minutes IS NULL OR prep_time_minutes > 0)
);
CREATE INDEX ix_menu_items_category ON menu_items (category_id, sort_order) WHERE archived_at IS NULL;
CREATE INDEX ix_menu_items_listing ON menu_items (available, diet_type) WHERE archived_at IS NULL;
CREATE INDEX ix_menu_items_name ON menu_items (lower(name));
CREATE TRIGGER trg_menu_items_updated_at BEFORE UPDATE ON menu_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- PORTION rows: mutually exclusive choices; price_amount replaces the base price.
-- ADD_ON rows: optional extras; price_amount is added to the unit price.
CREATE TABLE menu_customizations
(
    id           uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    menu_item_id uuid          NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
    kind         varchar(10)   NOT NULL,
    name         varchar(80)   NOT NULL,
    price_amount numeric(12, 2) NOT NULL DEFAULT 0,
    currency     varchar(3)    NOT NULL DEFAULT 'INR',
    is_default   boolean       NOT NULL DEFAULT false,
    available    boolean       NOT NULL DEFAULT true,
    sort_order   integer       NOT NULL DEFAULT 0,
    archived_at  timestamptz,
    created_at   timestamptz   NOT NULL DEFAULT now(),
    updated_at   timestamptz   NOT NULL DEFAULT now(),
    version      bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ck_mc_kind CHECK (kind IN ('PORTION', 'ADD_ON')),
    CONSTRAINT ck_mc_price CHECK (price_amount >= 0),
    CONSTRAINT ck_mc_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_mc_default_portion CHECK (NOT is_default OR kind = 'PORTION')
);
CREATE UNIQUE INDEX ux_mc_name ON menu_customizations (menu_item_id, kind, lower(name)) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX ux_mc_one_default_portion ON menu_customizations (menu_item_id) WHERE is_default AND archived_at IS NULL;
CREATE TRIGGER trg_menu_customizations_updated_at BEFORE UPDATE ON menu_customizations FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Optional time windows (e.g. breakfast-only items). No rows = available whenever ordering is open.
-- day_of_week NULL = every day. ISO-8601: 1 = Monday.
CREATE TABLE menu_item_availability
(
    id           uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    menu_item_id uuid        NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
    day_of_week  integer,
    start_time   time        NOT NULL,
    end_time     time        NOT NULL,
    valid_from   date,
    valid_until  date,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    version      bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ck_mia_day CHECK (day_of_week IS NULL OR day_of_week BETWEEN 1 AND 7),
    CONSTRAINT ck_mia_time CHECK (end_time > start_time),
    CONSTRAINT ck_mia_dates CHECK (valid_from IS NULL OR valid_until IS NULL OR valid_until >= valid_from)
);
CREATE INDEX ix_mia_item ON menu_item_availability (menu_item_id);
CREATE TRIGGER trg_mia_updated_at BEFORE UPDATE ON menu_item_availability FOR EACH ROW EXECUTE FUNCTION set_updated_at();
