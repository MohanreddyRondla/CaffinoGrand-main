-- =====================================================================================
-- V5: coupons, orders, order items (price snapshots), customisation snapshots,
-- order status history, pickup details, coupon redemptions.
-- Order status (kitchen/pickup flow) and payment status are separate columns.
-- =====================================================================================

CREATE TABLE coupons
(
    id                       uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    code                     citext        NOT NULL,
    description              varchar(300),
    discount_type            varchar(10)   NOT NULL,
    discount_value           numeric(12, 2) NOT NULL,
    max_discount_amount      numeric(12, 2),
    min_order_amount         numeric(12, 2),
    currency                 varchar(3)    NOT NULL DEFAULT 'INR',
    valid_from               timestamptz,
    valid_until              timestamptz,
    usage_limit_total        integer,
    usage_limit_per_customer integer,
    active                   boolean       NOT NULL DEFAULT true,
    created_at               timestamptz   NOT NULL DEFAULT now(),
    updated_at               timestamptz   NOT NULL DEFAULT now(),
    version                  bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ux_coupons_code UNIQUE (code),
    CONSTRAINT ck_coupons_code CHECK (code ~ '^[A-Za-z0-9_-]{3,30}$'),
    CONSTRAINT ck_coupons_type CHECK (discount_type IN ('PERCENT', 'FLAT')),
    CONSTRAINT ck_coupons_value CHECK (discount_value > 0 AND (discount_type <> 'PERCENT' OR discount_value <= 100)),
    CONSTRAINT ck_coupons_amounts CHECK ((max_discount_amount IS NULL OR max_discount_amount > 0) AND
                                         (min_order_amount IS NULL OR min_order_amount >= 0)),
    CONSTRAINT ck_coupons_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_coupons_window CHECK (valid_from IS NULL OR valid_until IS NULL OR valid_until > valid_from),
    CONSTRAINT ck_coupons_limits CHECK ((usage_limit_total IS NULL OR usage_limit_total > 0) AND
                                        (usage_limit_per_customer IS NULL OR usage_limit_per_customer > 0))
);
CREATE TRIGGER trg_coupons_updated_at BEFORE UPDATE ON coupons FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Human-friendly order numbers ("Order #1234").
CREATE SEQUENCE order_number_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE orders
(
    id                     uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    order_number           bigint        NOT NULL DEFAULT nextval('order_number_seq'),
    customer_id            uuid          REFERENCES customers (id) ON DELETE RESTRICT,
    -- Snapshots, so the order stays readable even if the profile changes or is anonymised.
    customer_name          varchar(120)  NOT NULL,
    customer_phone_e164    varchar(16)   NOT NULL,
    fulfilment_type        varchar(20)   NOT NULL,
    status                 varchar(20)   NOT NULL,
    payment_method         varchar(20)   NOT NULL,
    payment_status         varchar(20)   NOT NULL DEFAULT 'UNPAID',
    currency               varchar(3)    NOT NULL DEFAULT 'INR',
    subtotal_amount        numeric(12, 2) NOT NULL,
    tax_amount             numeric(12, 2) NOT NULL DEFAULT 0,
    -- Tax rate applied, copied from settings at checkout (rate changes never alter old orders).
    tax_rate_percent       numeric(5, 2),
    packaging_amount       numeric(12, 2) NOT NULL DEFAULT 0,
    discount_amount        numeric(12, 2) NOT NULL DEFAULT 0,
    total_amount           numeric(12, 2) NOT NULL,
    coupon_id              uuid          REFERENCES coupons (id) ON DELETE RESTRICT,
    coupon_code            varchar(30),
    kitchen_note           varchar(200),
    -- NULL = as soon as possible.
    scheduled_for          timestamptz,
    estimated_ready_at     timestamptz,
    placed_at              timestamptz,
    accepted_at            timestamptz,
    ready_at               timestamptz,
    completed_at           timestamptz,
    cancelled_at           timestamptz,
    cancellation_reason    varchar(300),
    -- Client-generated key: retrying "Place order" can never create a second order.
    idempotency_key        varchar(64)   NOT NULL,
    created_at             timestamptz   NOT NULL DEFAULT now(),
    updated_at             timestamptz   NOT NULL DEFAULT now(),
    version                bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ux_orders_number UNIQUE (order_number),
    CONSTRAINT ux_orders_idempotency UNIQUE (idempotency_key),
    CONSTRAINT ck_orders_phone CHECK (customer_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT ck_orders_fulfilment CHECK (fulfilment_type IN ('SELF_PICKUP', 'DRIVE_IN', 'DELIVERY')),
    CONSTRAINT ck_orders_status CHECK (status IN ('PENDING_PAYMENT', 'PLACED', 'ACCEPTED', 'PREPARING', 'READY',
                                                  'COMPLETED', 'REJECTED', 'CANCELLED')),
    CONSTRAINT ck_orders_payment_method CHECK (payment_method IN ('ONLINE', 'PAY_AT_PICKUP', 'COD')),
    CONSTRAINT ck_orders_payment_status CHECK (payment_status IN ('UNPAID', 'AUTHORIZED', 'PAID', 'PARTIALLY_REFUNDED',
                                                                  'REFUNDED', 'FAILED')),
    CONSTRAINT ck_orders_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_orders_amounts_non_negative CHECK (subtotal_amount >= 0 AND tax_amount >= 0 AND packaging_amount >= 0
                                                     AND discount_amount >= 0 AND total_amount >= 0),
    CONSTRAINT ck_orders_total CHECK (total_amount = subtotal_amount + tax_amount + packaging_amount - discount_amount),
    CONSTRAINT ck_orders_tax_rate CHECK (tax_rate_percent IS NULL OR tax_rate_percent BETWEEN 0 AND 100),
    CONSTRAINT ck_orders_coupon CHECK ((coupon_id IS NULL) = (coupon_code IS NULL)),
    CONSTRAINT ck_orders_cancel CHECK (status NOT IN ('REJECTED', 'CANCELLED') OR cancelled_at IS NOT NULL)
);
CREATE INDEX ix_orders_customer ON orders (customer_id, created_at DESC);
-- Admin "live orders" board.
CREATE INDEX ix_orders_active ON orders (status, created_at)
    WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'READY');
CREATE INDEX ix_orders_created ON orders (created_at);
CREATE INDEX ix_orders_coupon ON orders (coupon_id) WHERE coupon_id IS NOT NULL;
CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE order_items
(
    id               uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    order_id         uuid          NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    menu_item_id     uuid          REFERENCES menu_items (id) ON DELETE SET NULL,
    -- Snapshots at purchase time.
    item_name        varchar(120)  NOT NULL,
    diet_type        varchar(10)   NOT NULL,
    unit_price       numeric(12, 2) NOT NULL,
    quantity         integer       NOT NULL,
    line_total       numeric(12, 2) NOT NULL,
    currency         varchar(3)    NOT NULL DEFAULT 'INR',
    note             varchar(200),
    created_at       timestamptz   NOT NULL DEFAULT now(),
    updated_at       timestamptz   NOT NULL DEFAULT now(),
    version          bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ck_oi_diet CHECK (diet_type IN ('VEG', 'NON_VEG', 'EGG')),
    CONSTRAINT ck_oi_quantity CHECK (quantity > 0 AND quantity <= 99),
    CONSTRAINT ck_oi_price CHECK (unit_price >= 0),
    CONSTRAINT ck_oi_line_total CHECK (line_total = unit_price * quantity),
    CONSTRAINT ck_oi_currency CHECK (currency ~ '^[A-Z]{3}$')
);
CREATE INDEX ix_order_items_order ON order_items (order_id);
CREATE INDEX ix_order_items_menu_item ON order_items (menu_item_id);
CREATE TRIGGER trg_order_items_updated_at BEFORE UPDATE ON order_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE order_item_customizations
(
    id                    uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    order_item_id         uuid          NOT NULL REFERENCES order_items (id) ON DELETE CASCADE,
    menu_customization_id uuid          REFERENCES menu_customizations (id) ON DELETE SET NULL,
    kind                  varchar(10)   NOT NULL,
    name                  varchar(80)   NOT NULL,
    price_amount          numeric(12, 2) NOT NULL,
    currency              varchar(3)    NOT NULL DEFAULT 'INR',
    created_at            timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_oic_kind CHECK (kind IN ('PORTION', 'ADD_ON')),
    CONSTRAINT ck_oic_price CHECK (price_amount >= 0),
    CONSTRAINT ck_oic_currency CHECK (currency ~ '^[A-Z]{3}$')
);
CREATE INDEX ix_oic_order_item ON order_item_customizations (order_item_id);
-- At most one portion per order line.
CREATE UNIQUE INDEX ux_oic_one_portion ON order_item_customizations (order_item_id) WHERE kind = 'PORTION';

-- Append-only.
CREATE TABLE order_status_history
(
    id                 uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    order_id           uuid        NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    from_status        varchar(20),
    to_status          varchar(20) NOT NULL,
    actor_type         varchar(20) NOT NULL,
    changed_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
    note               varchar(300),
    created_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_osh_actor CHECK (actor_type IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
    CONSTRAINT ck_osh_to_status CHECK (to_status IN ('PENDING_PAYMENT', 'PLACED', 'ACCEPTED', 'PREPARING', 'READY',
                                                     'COMPLETED', 'REJECTED', 'CANCELLED'))
);
CREATE INDEX ix_osh_order ON order_status_history (order_id, created_at);

CREATE TABLE pickup_details
(
    id                     uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    order_id               uuid        NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    method                 varchar(20) NOT NULL,
    vehicle_number         varchar(20),
    vehicle_description    varchar(100),
    pickup_slot_start      timestamptz,
    pickup_slot_end        timestamptz,
    customer_arrived_at    timestamptz,
    handed_over_at         timestamptz,
    handed_over_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now(),
    version                bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_pickup_details_order UNIQUE (order_id),
    CONSTRAINT ck_pd_method CHECK (method IN ('SELF_PICKUP', 'DRIVE_IN')),
    -- Drive-in needs a vehicle number so staff can find the car (Checkout design).
    CONSTRAINT ck_pd_drive_in_vehicle CHECK (method <> 'DRIVE_IN' OR vehicle_number IS NOT NULL),
    CONSTRAINT ck_pd_slot CHECK (pickup_slot_end IS NULL OR (pickup_slot_start IS NOT NULL AND pickup_slot_end > pickup_slot_start))
);
CREATE TRIGGER trg_pickup_details_updated_at BEFORE UPDATE ON pickup_details FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE coupon_redemptions
(
    id              uuid PRIMARY KEY       DEFAULT gen_random_uuid(),
    coupon_id       uuid          NOT NULL REFERENCES coupons (id) ON DELETE RESTRICT,
    order_id        uuid          NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    customer_id     uuid          REFERENCES customers (id) ON DELETE SET NULL,
    discount_amount numeric(12, 2) NOT NULL,
    currency        varchar(3)    NOT NULL DEFAULT 'INR',
    status          varchar(20)   NOT NULL DEFAULT 'APPLIED',
    reversed_at     timestamptz,
    created_at      timestamptz   NOT NULL DEFAULT now(),
    updated_at      timestamptz   NOT NULL DEFAULT now(),
    version         bigint        NOT NULL DEFAULT 0,
    CONSTRAINT ux_coupon_redemptions_order UNIQUE (order_id),
    CONSTRAINT ck_cr_status CHECK (status IN ('APPLIED', 'REVERSED')),
    CONSTRAINT ck_cr_amount CHECK (discount_amount > 0),
    CONSTRAINT ck_cr_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT ck_cr_reversed CHECK ((status = 'REVERSED') = (reversed_at IS NOT NULL))
);
-- Usage-limit checks count APPLIED redemptions per coupon and per customer.
CREATE INDEX ix_cr_coupon ON coupon_redemptions (coupon_id) WHERE status = 'APPLIED';
CREATE INDEX ix_cr_coupon_customer ON coupon_redemptions (coupon_id, customer_id) WHERE status = 'APPLIED';
CREATE TRIGGER trg_coupon_redemptions_updated_at BEFORE UPDATE ON coupon_redemptions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
