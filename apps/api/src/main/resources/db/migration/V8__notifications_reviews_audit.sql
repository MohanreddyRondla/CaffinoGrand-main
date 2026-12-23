-- =====================================================================================
-- V8: notifications (SMS / WhatsApp / email outbox), reviews, audit logs.
-- =====================================================================================

CREATE TABLE notifications
(
    id                  uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    user_id             uuid         REFERENCES users (id) ON DELETE SET NULL,
    channel             varchar(20)  NOT NULL,
    recipient           varchar(320) NOT NULL,
    template_code       varchar(100) NOT NULL,
    category            varchar(30)  NOT NULL,
    payload             jsonb        NOT NULL DEFAULT '{}'::jsonb,
    status              varchar(20)  NOT NULL DEFAULT 'PENDING',
    provider_message_id varchar(128),
    related_entity_type varchar(40),
    related_entity_id   uuid,
    attempts            integer      NOT NULL DEFAULT 0,
    last_error          varchar(1000),
    scheduled_at        timestamptz  NOT NULL DEFAULT now(),
    sent_at             timestamptz,
    delivered_at        timestamptz,
    read_at             timestamptz,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    version             bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ck_notif_channel CHECK (channel IN ('SMS', 'WHATSAPP', 'EMAIL', 'IN_APP')),
    CONSTRAINT ck_notif_category CHECK (category IN ('AUTH', 'ORDER_UPDATES', 'BOOKING_UPDATES', 'MARKETING', 'STAFF_ALERT')),
    CONSTRAINT ck_notif_status CHECK (status IN ('PENDING', 'QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED')),
    CONSTRAINT ck_notif_attempts CHECK (attempts >= 0),
    CONSTRAINT ck_notif_related CHECK ((related_entity_type IS NULL) = (related_entity_id IS NULL))
);
CREATE UNIQUE INDEX ux_notif_provider_message ON notifications (channel, provider_message_id)
    WHERE provider_message_id IS NOT NULL;
-- Outbox polling: pending notifications that are due.
CREATE INDEX ix_notif_outbox ON notifications (scheduled_at) WHERE status IN ('PENDING', 'QUEUED');
CREATE INDEX ix_notif_user ON notifications (user_id, created_at DESC);
CREATE INDEX ix_notif_related ON notifications (related_entity_type, related_entity_id);
CREATE TRIGGER trg_notifications_updated_at BEFORE UPDATE ON notifications FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE reviews
(
    id                    uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    customer_id           uuid        NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    order_id              uuid        REFERENCES orders (id) ON DELETE SET NULL,
    rating                integer     NOT NULL,
    comment               varchar(1000),
    status                varchar(20) NOT NULL DEFAULT 'PENDING',
    moderated_by_user_id  uuid        REFERENCES users (id) ON DELETE SET NULL,
    moderated_at          timestamptz,
    published_at          timestamptz,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    version               bigint      NOT NULL DEFAULT 0,
    CONSTRAINT ck_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT ck_reviews_status CHECK (status IN ('PENDING', 'PUBLISHED', 'HIDDEN')),
    CONSTRAINT ck_reviews_published CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL)
);
-- One review per order. Only genuine customers can review (the website shows no invented reviews).
CREATE UNIQUE INDEX ux_reviews_order ON reviews (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX ix_reviews_status ON reviews (status, published_at DESC);
CREATE TRIGGER trg_reviews_updated_at BEFORE UPDATE ON reviews FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Append-only, enforced by the trigger below. Never store OTPs, passwords, tokens or full card data here.
CREATE TABLE audit_logs
(
    id            uuid PRIMARY KEY      DEFAULT gen_random_uuid(),
    actor_type    varchar(20)  NOT NULL,
    actor_user_id uuid         REFERENCES users (id) ON DELETE SET NULL,
    action        varchar(100) NOT NULL,
    entity_type   varchar(60)  NOT NULL,
    entity_id     uuid,
    before_state  jsonb,
    after_state   jsonb,
    ip_address    varchar(45),
    user_agent    varchar(500),
    request_id    varchar(64),
    created_at    timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_audit_actor CHECK (actor_type IN ('CUSTOMER', 'STAFF', 'SYSTEM'))
);
CREATE INDEX ix_audit_entity ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX ix_audit_actor ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX ix_audit_created ON audit_logs (created_at);

CREATE OR REPLACE FUNCTION prevent_audit_log_change() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    -- A user deletion sets actor_user_id to NULL through ON DELETE SET NULL; allow only that change.
    IF TG_OP = 'UPDATE'
        AND NEW.actor_user_id IS NULL
        AND (NEW.id, NEW.actor_type, NEW.action, NEW.entity_type, NEW.entity_id, NEW.created_at)
            IS NOT DISTINCT FROM (OLD.id, OLD.actor_type, OLD.action, OLD.entity_type, OLD.entity_id, OLD.created_at)
        AND NEW.before_state IS NOT DISTINCT FROM OLD.before_state
        AND NEW.after_state IS NOT DISTINCT FROM OLD.after_state THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'audit_logs is append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER trg_audit_logs_append_only
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_change();
