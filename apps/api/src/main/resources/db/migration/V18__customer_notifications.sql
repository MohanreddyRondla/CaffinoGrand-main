-- =====================================================================================
-- V18: customer in-app notifications. Additive only: no existing row, column, constraint
-- or index is changed or removed.
--
-- Customer notifications reuse the notifications table (V8) exactly as staff notifications
-- do (V16): channel IN_APP, one row per recipient and event (user_id + dedupe_key), read_at.
-- Their category is ORDER_UPDATES, BOOKING_UPDATES or MARKETING (never STAFF_ALERT), and the
-- payload holds topic / title / body / link. A notification the customer deletes is kept as
-- status CANCELLED and hidden, so a retried event can never bring it back.
--
-- 1. customer_inapp_preferences: what a customer wants to see under the bell. No row means
--    the default: order, booking and party hall updates on; every promotional kind off, so
--    promotional notifications need an explicit opt-in. (The existing
--    customer_notification_preferences table covers SMS / WhatsApp / email only and forbids IN_APP.)
-- 2. customer_notification_topics: the Owner's switches (Admin > Settings > Notifications).
--    A topic that is off creates no customer notifications.
-- 3. customer_announcements: what the Owner sent as an offer or announcement, and to how many.
-- 4. One partial index for the customer bell.
--
-- Rollback (manual, if ever needed; nothing else depends on these objects):
--   DROP INDEX ix_notif_customer_inbox;
--   DROP TABLE customer_announcements, customer_notification_topics, customer_inapp_preferences;
-- =====================================================================================

-- ------------------------------------------------------------------ 1. customer preferences
CREATE TABLE customer_inapp_preferences
(
    id          uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    customer_id uuid        NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    preference  varchar(40) NOT NULL,
    enabled     boolean     NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    version     bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ux_cip_customer_preference UNIQUE (customer_id, preference),
    CONSTRAINT ck_cip_preference CHECK (preference IN (
        'ORDER_CONFIRMATION', 'ORDER_PREPARATION', 'ORDER_READY', 'ORDER_CANCELLATION_REFUND',
        'BOOKING_CONFIRMATION', 'BOOKING_REMINDERS', 'BOOKING_CHANGES',
        'HALL_ENQUIRY', 'HALL_QUOTATION', 'HALL_CONFIRMATION',
        'OFFERS', 'NEW_DISHES', 'SEASONAL', 'ANNOUNCEMENTS'))
);
CREATE TRIGGER trg_customer_inapp_preferences_updated_at
    BEFORE UPDATE ON customer_inapp_preferences
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------------ 2. the Owner's switches
CREATE TABLE customer_notification_topics
(
    topic      varchar(30) PRIMARY KEY,
    enabled    boolean     NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    version    bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ck_cnt_topic CHECK (topic IN ('ORDERS', 'TABLE_BOOKINGS', 'PARTY_HALL', 'OFFERS'))
);
CREATE TRIGGER trg_customer_notification_topics_updated_at
    BEFORE UPDATE ON customer_notification_topics
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
-- Configuration rows (not business data): every topic starts on.
INSERT INTO customer_notification_topics (topic) VALUES ('ORDERS'), ('TABLE_BOOKINGS'), ('PARTY_HALL'), ('OFFERS');

-- ------------------------------------------------------------------ 3. announcements sent
CREATE TABLE customer_announcements
(
    id         uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    kind       varchar(40)  NOT NULL,
    title      varchar(120) NOT NULL,
    body       varchar(500) NOT NULL,
    link       varchar(200),
    recipients integer      NOT NULL DEFAULT 0,
    sent_by    uuid         REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    updated_at timestamptz  NOT NULL DEFAULT now(),
    version    bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ck_ca_kind CHECK (kind IN ('OFFERS', 'NEW_DISHES', 'SEASONAL', 'ANNOUNCEMENTS')),
    CONSTRAINT ck_ca_recipients CHECK (recipients >= 0),
    CONSTRAINT ck_ca_link CHECK (link IS NULL OR link LIKE '/%')
);
CREATE TRIGGER trg_customer_announcements_updated_at
    BEFORE UPDATE ON customer_announcements
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX ix_customer_announcements_created ON customer_announcements (created_at DESC);

-- ------------------------------------------------------------------ 4. the customer bell
-- A customer's visible in-app notifications, newest first (staff rows are STAFF_ALERT).
CREATE INDEX ix_notif_customer_inbox ON notifications (user_id, created_at DESC)
    WHERE channel = 'IN_APP' AND category <> 'STAFF_ALERT' AND status <> 'CANCELLED';