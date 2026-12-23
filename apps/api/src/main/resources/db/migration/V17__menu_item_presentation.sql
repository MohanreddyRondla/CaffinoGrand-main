-- Phase 11: richer dish presentation for the customer menu. Additive only: no existing row, column or
-- constraint changes, and every new column is optional (or defaults to false), so existing dishes are unaffected.
ALTER TABLE menu_items
    ADD COLUMN long_description varchar(2000),
    ADD COLUMN original_price   numeric(12, 2),
    ADD COLUMN bestseller       boolean NOT NULL DEFAULT false,
    ADD COLUMN new_arrival      boolean NOT NULL DEFAULT false,
    ADD COLUMN dietary_info     varchar(300);

-- A "was" price is only meaningful when it is higher than the current price.
ALTER TABLE menu_items
    ADD CONSTRAINT ck_menu_items_original_price CHECK (original_price IS NULL OR original_price > base_price);

COMMENT ON COLUMN menu_items.long_description IS 'Longer text for the dish page (the short description stays on cards)';
COMMENT ON COLUMN menu_items.original_price   IS 'Optional earlier price shown struck through; always higher than base_price';
COMMENT ON COLUMN menu_items.bestseller       IS 'Marked by the restaurant; shown as a badge and used by the bestseller filter';
COMMENT ON COLUMN menu_items.new_arrival      IS 'Marked by the restaurant; shown as a "New" badge';
COMMENT ON COLUMN menu_items.dietary_info     IS 'Free text, e.g. "Contains dairy and nuts"';
