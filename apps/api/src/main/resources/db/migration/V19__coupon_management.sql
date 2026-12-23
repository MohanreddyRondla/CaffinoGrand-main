-- V19: coupon management. Additive only: existing coupons, orders and redemptions are untouched and keep
-- working exactly as before (every new column is nullable or has a default that means "no extra rule").
-- No coupons are seeded.

ALTER TABLE coupons
    ADD COLUMN name                     varchar(80),
    ADD COLUMN internal_notes           varchar(500),
    ADD COLUMN max_order_amount         numeric(12, 2),
    -- Which pickup method the coupon works with.
    ADD COLUMN fulfilment_scope         varchar(12) NOT NULL DEFAULT 'BOTH',
    -- Minimum number of eligible items in the cart.
    ADD COLUMN min_item_quantity        integer,
    -- Leave out dishes that already show a reduced price (original_price above the selling price).
    ADD COLUMN exclude_discounted_items boolean     NOT NULL DEFAULT false,
    -- Shown under "Available offers" in the cart. Unlisted codes work only for customers who know them.
    ADD COLUMN listed                   boolean     NOT NULL DEFAULT false,
    ADD COLUMN created_by               uuid        REFERENCES users (id) ON DELETE SET NULL,
    ADD CONSTRAINT ck_coupons_scope CHECK (fulfilment_scope IN ('BOTH', 'SELF_PICKUP', 'DRIVE_IN')),
    ADD CONSTRAINT ck_coupons_max_order CHECK (max_order_amount IS NULL OR
                                               (max_order_amount > 0 AND
                                                (min_order_amount IS NULL OR max_order_amount >= min_order_amount))),
    ADD CONSTRAINT ck_coupons_min_qty CHECK (min_item_quantity IS NULL OR min_item_quantity > 0);

-- Categories and dishes a coupon is limited to (INCLUDE) or never discounts (EXCLUDE).
-- No INCLUDE rows = the whole menu.
CREATE TABLE coupon_targets
(
    coupon_id    uuid       NOT NULL REFERENCES coupons (id) ON DELETE CASCADE,
    mode         varchar(8) NOT NULL,
    category_id  uuid       REFERENCES food_categories (id) ON DELETE CASCADE,
    menu_item_id uuid       REFERENCES menu_items (id) ON DELETE CASCADE,
    CONSTRAINT ck_coupon_targets_mode CHECK (mode IN ('INCLUDE', 'EXCLUDE')),
    CONSTRAINT ck_coupon_targets_one CHECK ((category_id IS NULL) <> (menu_item_id IS NULL))
);

CREATE UNIQUE INDEX ux_coupon_targets_category ON coupon_targets (coupon_id, category_id) WHERE category_id IS NOT NULL;
CREATE UNIQUE INDEX ux_coupon_targets_item ON coupon_targets (coupon_id, menu_item_id) WHERE menu_item_id IS NOT NULL;

-- What the redemption looked like when it happened, for the coupon's history.
ALTER TABLE coupon_redemptions
    ADD COLUMN customer_phone varchar(20),
    ADD COLUMN order_subtotal numeric(12, 2);

CREATE INDEX ix_cr_coupon_created ON coupon_redemptions (coupon_id, created_at DESC);
