package in.caffinogrand.api.notifications.customer;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditRecorded;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.notifications.customer.CustomerNotificationComposer.Draft;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.AdminView;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.Announcement;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.AnnouncementRequest;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.Audience;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.Channels;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.CustomerNotificationDto;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.CustomerNotificationPage;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.Preference;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.PreferenceChange;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.Preferences;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.TopicChange;
import in.caffinogrand.api.notifications.web.CustomerNotificationDtos.TopicSetting;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * In-app notifications for customers.
 *
 * <h2>How a notification comes to exist</h2>
 * <ol>
 *   <li>A business change commits (order accepted, booking confirmed, quotation shared, refund completed…) and its
 *       audit event is recorded, as it always has been.</li>
 *   <li>Once that has committed, {@link CustomerNotificationListener} calls {@link #notifyCustomer}.</li>
 *   <li>{@link CustomerNotificationComposer} finds the record's own customer and writes the text; one row is
 *       stored for that customer, in its own transaction, if the restaurant has the topic switched on and the
 *       customer has not switched that kind of update off.</li>
 * </ol>
 * The only other source is {@link #sendAnnouncement}: a message the Owner writes, stored for the customers who
 * have opted in to that kind of promotional message, and for nobody else.
 *
 * <h2>Guarantees</h2>
 * <ul>
 *   <li><b>No duplicates</b>: (customer, dedupe key) is unique in the database and the insert ignores a conflict,
 *       so a retried request or a replayed webhook cannot notify twice. A notification the customer deleted is
 *       kept (hidden), so it cannot come back either.</li>
 *   <li><b>Own notifications only</b>: every read and change is scoped by the signed-in customer's user id, taken
 *       from the session, never from the request. Someone else's notification is "not found".</li>
 *   <li><b>Never from the browser</b>: no customer endpoint creates a notification.</li>
 *   <li><b>Never in the way</b>: a failure here is logged and swallowed; it cannot fail an order, a booking or a payment.</li>
 *   <li><b>In-app only</b>: nothing is sent by email, SMS or browser push, because no provider for customer messages
 *       is configured. Those channels are reported as unavailable; no delivery is ever simulated.</li>
 * </ul>
 */
@Service
public class CustomerNotificationService {

    static final int MAX_PAGE_SIZE = 50;
    /** Customer rows: in-app, not a staff alert, not deleted by the customer. */
    private static final String MINE = " FROM notifications WHERE user_id = :user AND channel = 'IN_APP' AND category <> 'STAFF_ALERT' AND status <> 'CANCELLED'";
    /** Customer messages by email, SMS or browser push are not configured: in-app is the only channel. */
    private static final Channels CHANNELS = new Channels(true, false, false, false);

    private final NamedParameterJdbcTemplate jdbc;
    private final CustomerNotificationComposer composer;
    private final ObjectMapper mapper;
    private final AuditService audit;

    public CustomerNotificationService(NamedParameterJdbcTemplate jdbc, CustomerNotificationComposer composer, ObjectMapper mapper, AuditService audit) {
        this.jdbc = jdbc;
        this.composer = composer;
        this.mapper = mapper;
        this.audit = audit;
    }

    // ------------------------------------------------------------------ creating

    /**
     * Stores the notification for the record's customer. Runs in its own transaction, after the audit entry
     * (and the business change) have committed.
     *
     * @return 1 when a notification was stored, 0 otherwise (not a customer event, no customer account, topic
     *         switched off by the restaurant, switched off by the customer, or a duplicate)
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public int notifyCustomer(AuditRecorded recorded) {
        Draft d = composer.compose(recorded).orElse(null);
        if (d == null) return 0;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("user", d.userId())
                .addValue("type", d.type())
                .addValue("category", d.key().topic().category())
                .addValue("payload", payload(d.key().topic(), d.title(), d.body(), d.link()))
                .addValue("relatedType", d.relatedId() == null ? null : d.relatedType())
                .addValue("relatedId", d.relatedId())
                .addValue("dedupe", d.dedupeKey())
                .addValue("topic", d.key().topic().name())
                .addValue("key", d.key().name())
                .addValue("defaultOn", d.key().onByDefault());
        // One statement decides and inserts: the customer must be an active customer, the restaurant must have the
        // topic on, and the customer must not have switched this kind of update off. A row that already exists for
        // this customer and event is skipped by the database, so this is safe to run twice or concurrently.
        return jdbc.update("""
                INSERT INTO notifications (user_id, channel, recipient, template_code, category, payload, status,
                                           related_entity_type, related_entity_id, sent_at, dedupe_key)
                SELECT u.id, 'IN_APP', 'customer', :type, :category, CAST(:payload AS jsonb), 'SENT',
                       CAST(:relatedType AS varchar), CAST(:relatedId AS uuid), now(), :dedupe
                  FROM users u
                  JOIN customers c ON c.user_id = u.id
                 WHERE u.id = :user AND u.user_type = 'CUSTOMER' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
                   AND coalesce((SELECT t.enabled FROM customer_notification_topics t WHERE t.topic = :topic), true)
                   AND coalesce((SELECT p.enabled FROM customer_inapp_preferences p WHERE p.customer_id = c.id AND p.preference = :key), :defaultOn)
                ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING""", params);
    }

    private String payload(CustomerNotificationTopic topic, String title, String body, String link) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("topic", topic.name());
        payload.put("title", title);
        payload.put("body", body);
        payload.put("link", link);
        return mapper.writeValueAsString(payload);
    }

    // ------------------------------------------------------------------ reading (own notifications only)

    /**
     * @param filter "ORDERS", "BOOKINGS" (table bookings and party hall), "OFFERS", or null for everything
     */
    @Transactional(readOnly = true)
    public CustomerNotificationPage list(AuthPrincipal customer, boolean unreadOnly, String filter, int page, int size) {
        int pageSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        int pageIndex = Math.max(page, 0);
        List<String> topics = switch (filter == null ? "" : filter) {
            case "ORDERS" -> List.of("ORDERS");
            case "BOOKINGS" -> List.of("TABLE_BOOKINGS", "PARTY_HALL");
            case "OFFERS" -> List.of("OFFERS");
            default -> Arrays.stream(CustomerNotificationTopic.values()).map(Enum::name).toList();
        };
        MapSqlParameterSource params = new MapSqlParameterSource("user", customer.userId())
                .addValue("topics", topics).addValue("limit", pageSize).addValue("offset", (long) pageIndex * pageSize);
        String where = MINE + " AND payload ->> 'topic' IN (:topics)" + (unreadOnly ? " AND read_at IS NULL" : "");
        Long total = jdbc.queryForObject("SELECT count(*)" + where, params, Long.class);
        long count = total == null ? 0 : total;
        List<CustomerNotificationDto> rows = jdbc.query("SELECT id, template_code, payload, created_at, read_at" + where
                + " ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset", params, rowMapper());
        return new CustomerNotificationPage(rows, unreadCount(customer), pageIndex, pageSize, (int) Math.ceil(count / (double) pageSize), count);
    }

    @Transactional(readOnly = true)
    public long unreadCount(AuthPrincipal customer) {
        Long n = jdbc.queryForObject("SELECT count(*)" + MINE + " AND read_at IS NULL", Map.of("user", customer.userId()), Long.class);
        return n == null ? 0 : n;
    }

    // ------------------------------------------------------------------ read state and deleting (own only)

    /** Marks one of the customer's own notifications as read. Another person's notification does not exist for them. */
    @Transactional
    public long markRead(AuthPrincipal customer, UUID id) {
        requireOwn(customer, id);
        jdbc.update("UPDATE notifications SET read_at = now(), status = 'READ', version = version + 1 WHERE id = :id AND user_id = :user AND read_at IS NULL",
                Map.of("id", id, "user", customer.userId()));
        return unreadCount(customer);
    }

    @Transactional
    public long markAllRead(AuthPrincipal customer) {
        jdbc.update("UPDATE notifications SET read_at = now(), status = 'READ', version = version + 1"
                + " WHERE user_id = :user AND channel = 'IN_APP' AND category <> 'STAFF_ALERT' AND status <> 'CANCELLED' AND read_at IS NULL",
                Map.of("user", customer.userId()));
        return 0;
    }

    /**
     * Removes one of the customer's own notifications from their list. The row is kept, hidden, so the same
     * event can never notify them again.
     */
    @Transactional
    public long delete(AuthPrincipal customer, UUID id) {
        requireOwn(customer, id);
        jdbc.update("UPDATE notifications SET status = 'CANCELLED', read_at = coalesce(read_at, now()), version = version + 1 WHERE id = :id AND user_id = :user",
                Map.of("id", id, "user", customer.userId()));
        return unreadCount(customer);
    }

    private void requireOwn(AuthPrincipal customer, UUID id) {
        Integer found = jdbc.queryForObject("SELECT count(*)" + MINE + " AND id = :id", Map.of("id", id, "user", customer.userId()), Integer.class);
        if (found == null || found == 0) throw ApiException.notFound("Notification");
    }

    // ------------------------------------------------------------------ the customer's own preferences

    @Transactional(readOnly = true)
    public Preferences preferences(AuthPrincipal customer) {
        Map<String, Boolean> saved = new LinkedHashMap<>();
        jdbc.query("""
                SELECT p.preference, p.enabled FROM customer_inapp_preferences p
                  JOIN customers c ON c.id = p.customer_id WHERE c.user_id = :user""", Map.of("user", customer.userId()),
                (rs) -> { saved.put(rs.getString("preference"), rs.getBoolean("enabled")); });
        Map<String, Boolean> topics = topicStates();
        List<Preference> out = new ArrayList<>();
        for (CustomerNotificationKey k : CustomerNotificationKey.values()) {
            out.add(new Preference(k.name(), k.topic().name(), saved.getOrDefault(k.name(), k.onByDefault()), k.promotional(), k.sent(),
                    !topics.getOrDefault(k.topic().name(), true)));
        }
        return new Preferences(out, CHANNELS);
    }

    @Transactional
    public Preferences updatePreferences(AuthPrincipal customer, List<PreferenceChange> changes) {
        Map<String, Boolean> requested = new LinkedHashMap<>();
        for (PreferenceChange c : changes) requested.put(CustomerNotificationKey.valueOf(c.key()).name(), c.enabled());
        requested.forEach((key, enabled) -> jdbc.update("""
                INSERT INTO customer_inapp_preferences (customer_id, preference, enabled)
                SELECT c.id, :key, :enabled FROM customers c WHERE c.user_id = :user
                ON CONFLICT (customer_id, preference) DO UPDATE SET enabled = EXCLUDED.enabled, version = customer_inapp_preferences.version + 1""",
                new MapSqlParameterSource("user", customer.userId()).addValue("key", key).addValue("enabled", enabled)));
        AuditService.AuditEvent e = AuditService.AuditEvent.of(AuditActions.CUSTOMER_NOTIFICATION_PREFERENCES_UPDATED, ActorType.CUSTOMER, customer.userId(),
                "customer_inapp_preferences", null, new LinkedHashMap<>(requested));
        AfterCommit.run(() -> audit.record(e));
        return preferences(customer);
    }

    // ------------------------------------------------------------------ admin: the restaurant's switches

    @Transactional(readOnly = true)
    public AdminView adminView() {
        Map<String, Boolean> topics = topicStates();
        List<TopicSetting> settings = Arrays.stream(CustomerNotificationTopic.values())
                .map(t -> new TopicSetting(t.name(), topics.getOrDefault(t.name(), true))).toList();
        List<Audience> audiences = new ArrayList<>();
        for (CustomerNotificationKey k : CustomerNotificationKey.values()) {
            if (!k.promotional()) continue;
            Long n = jdbc.queryForObject("""
                    SELECT count(*) FROM customer_inapp_preferences p
                      JOIN customers c ON c.id = p.customer_id
                      JOIN users u ON u.id = c.user_id AND u.user_type = 'CUSTOMER' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
                     WHERE p.preference = :key AND p.enabled""", Map.of("key", k.name()), Long.class);
            audiences.add(new Audience(k.name(), n == null ? 0 : n));
        }
        List<Announcement> recent = jdbc.query("SELECT id, kind, title, body, link, recipients, created_at FROM customer_announcements ORDER BY created_at DESC LIMIT 10",
                (rs, n) -> new Announcement(rs.getObject("id", UUID.class), rs.getString("kind"), rs.getString("title"), rs.getString("body"),
                        rs.getString("link"), rs.getInt("recipients"), instant(rs, "created_at")));
        return new AdminView(settings, CHANNELS, audiences, recent);
    }

    @Transactional
    public AdminView updateTopics(AuthPrincipal staff, List<TopicChange> changes) {
        Map<String, Boolean> requested = new LinkedHashMap<>();
        for (TopicChange c : changes) requested.put(CustomerNotificationTopic.valueOf(c.topic()).name(), c.enabled());
        requested.forEach((topic, enabled) -> jdbc.update("""
                INSERT INTO customer_notification_topics (topic, enabled) VALUES (:topic, :enabled)
                ON CONFLICT (topic) DO UPDATE SET enabled = EXCLUDED.enabled, version = customer_notification_topics.version + 1""",
                new MapSqlParameterSource("topic", topic).addValue("enabled", enabled)));
        AuditService.AuditEvent e = AuditService.AuditEvent.of(AuditActions.CUSTOMER_NOTIFICATION_SETTINGS_UPDATED, ActorType.STAFF, staff.userId(),
                "customer_notification_topics", null, new LinkedHashMap<>(requested));
        AfterCommit.run(() -> audit.record(e));
        return adminView();
    }

    /**
     * Stores the Owner's message for every active customer who has opted in to this kind of promotional
     * message. A customer who has not opted in receives nothing, whatever the request says.
     */
    @Transactional
    public AdminView sendAnnouncement(AuthPrincipal staff, AnnouncementRequest request) {
        CustomerNotificationKey kind = CustomerNotificationKey.valueOf(request.kind());
        if (!topicStates().getOrDefault(CustomerNotificationTopic.OFFERS.name(), true)) {
            throw new FieldValidationException("kind", "Offers and announcements are switched off. Switch them on before sending one.");
        }
        String link = request.link() == null || request.link().isBlank() ? null : request.link().trim();
        String title = request.title().trim();
        String body = request.message().trim();
        UUID id = jdbc.queryForObject("""
                INSERT INTO customer_announcements (kind, title, body, link, sent_by) VALUES (:kind, :title, :body, :link, :by) RETURNING id""",
                new MapSqlParameterSource("kind", kind.name()).addValue("title", title).addValue("body", body).addValue("link", link).addValue("by", staff.userId()),
                UUID.class);
        int recipients = jdbc.update("""
                INSERT INTO notifications (user_id, channel, recipient, template_code, category, payload, status,
                                           related_entity_type, related_entity_id, sent_at, dedupe_key)
                SELECT u.id, 'IN_APP', 'customer', :type, 'MARKETING', CAST(:payload AS jsonb), 'SENT', 'customer_announcement', :id, now(), :dedupe
                  FROM customer_inapp_preferences p
                  JOIN customers c ON c.id = p.customer_id
                  JOIN users u ON u.id = c.user_id AND u.user_type = 'CUSTOMER' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
                 WHERE p.preference = :kind AND p.enabled
                ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING""",
                new MapSqlParameterSource("type", "announcement." + kind.name().toLowerCase())
                        .addValue("payload", payload(CustomerNotificationTopic.OFFERS, title, body, link))
                        .addValue("id", id).addValue("dedupe", "announcement:" + id).addValue("kind", kind.name()));
        jdbc.update("UPDATE customer_announcements SET recipients = :n WHERE id = :id", new MapSqlParameterSource("n", recipients).addValue("id", id));
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("kind", kind.name());
        details.put("recipients", recipients);
        AuditService.AuditEvent e = AuditService.AuditEvent.of(AuditActions.CUSTOMER_ANNOUNCEMENT_SENT, ActorType.STAFF, staff.userId(), "customer_announcement", id, details);
        AfterCommit.run(() -> audit.record(e));
        return adminView();
    }

    // ------------------------------------------------------------------ helpers

    private Map<String, Boolean> topicStates() {
        Map<String, Boolean> topics = new LinkedHashMap<>();
        jdbc.query("SELECT topic, enabled FROM customer_notification_topics", Map.of(), (rs) -> { topics.put(rs.getString("topic"), rs.getBoolean("enabled")); });
        return topics;
    }

    private RowMapper<CustomerNotificationDto> rowMapper() {
        return (rs, n) -> {
            JsonNode payload = mapper.readTree(rs.getString("payload"));
            return new CustomerNotificationDto(rs.getObject("id", UUID.class), text(payload, "topic"), rs.getString("template_code"),
                    text(payload, "title"), text(payload, "body"), text(payload, "link"), instant(rs, "created_at"), instant(rs, "read_at"));
        };
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asString();
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime t = rs.getObject(column, OffsetDateTime.class);
        return t == null ? null : t.toInstant();
    }
}
