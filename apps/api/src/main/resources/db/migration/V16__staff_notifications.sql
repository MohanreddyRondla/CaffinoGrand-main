-- =====================================================================================
-- V16: staff in-app notifications and report indexes (Phase 10). Additive only: no existing
-- row, column, constraint or index is changed or removed.
--
-- 1. notifications.dedupe_key: the same event can never notify the same person twice
--    (retried requests, replayed webhooks). In-app rows reuse the V8 table (channel IN_APP,
--    category STAFF_ALERT, payload = title / body / link / topic, read_at).
-- 2. staff_notification_preferences: per staff member, which topics appear under the bell.
--    The existing customer_notification_preferences table is customer-only and forbids IN_APP.
-- 3. Three partial indexes for the reports and the dashboard, which filter by the time an
--    order was placed, a payment was received and a refund completed. Until now those columns
--    had no index (orders were indexed by created_at only).
--
-- Rollback (manual, if ever needed; nothing else depends on these objects):
--   DROP INDEX ix_refunds_processed, ix_payments_captured, ix_orders_placed;
--   DROP TABLE staff_notification_preferences;
--   DROP INDEX ix_notif_inbox_unread, ux_notif_dedupe;
--   ALTER TABLE notifications DROP COLUMN dedupe_key;
-- =====================================================================================

-- ------------------------------------------------------------------ 1. notifications
ALTER TABLE notifications
    ADD COLUMN dedupe_key varchar(160);

-- One notification per recipient and event. Rows without a key (the SMS / email outbox) are not affected.
CREATE UNIQUE INDEX ux_notif_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

-- The bell: a staff member's unread in-app notifications, newest first.
CREATE INDEX ix_notif_inbox_unread ON notifications (user_id, created_at DESC)
    WHERE channel = 'IN_APP' AND read_at IS NULL;

-- ------------------------------------------------------------------ 2. staff preferences
CREATE TABLE staff_notification_preferences
(
    id         uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    topic      varchar(30) NOT NULL,
    enabled    boolean     NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    version    bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_snp_user_topic UNIQUE (user_id, topic),
    CONSTRAINT ck_snp_topic CHECK (topic IN ('ORDERS', 'PAYMENTS', 'TABLE_BOOKINGS', 'PARTY_HALL', 'SYSTEM'))
);
CREATE TRIGGER trg_staff_notification_preferences_updated_at
    BEFORE UPDATE ON staff_notification_preferences
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ 3. report indexes
CREATE INDEX ix_orders_placed ON orders (placed_at) WHERE placed_at IS NOT NULL;
CREATE INDEX ix_payments_captured ON payments (captured_at) WHERE captured_at IS NOT NULL;
CREATE INDEX ix_refunds_processed ON refunds (processed_at) WHERE status = 'PROCESSED';
