package in.caffinogrand.api.notifications.staff;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditRecorded;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.notifications.staff.StaffNotificationComposer.Draft;
import in.caffinogrand.api.notifications.web.NotificationDtos.NotificationPage;
import in.caffinogrand.api.notifications.web.NotificationDtos.PreferenceChange;
import in.caffinogrand.api.notifications.web.NotificationDtos.PreferenceDto;
import in.caffinogrand.api.notifications.web.NotificationDtos.StaffNotificationDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
 * In-app notifications for staff (Phase 10).
 *
 * <h2>How a notification comes to exist</h2>
 * <ol>
 *   <li>A business change commits (order placed, booking approved, payment verified…). The business
 *       service records its audit event after that commit, as it always has.</li>
 *   <li>{@code AuditService} saves the entry and publishes {@link AuditRecorded}; once that has
 *       committed too, {@link StaffNotificationListener} calls {@link #notifyStaff}.</li>
 *   <li>{@link #notifyStaff} <b>stores</b> one row per recipient in its own transaction. The recipients are
 *       the active staff who hold the topic's permission, have not switched the topic off, and did not
 *       perform the action themselves.</li>
 *   <li>Only after those rows have committed are they pushed to the recipients who are connected
 *       ({@link StaffNotificationsHandler}). A staff member who is offline, or whose connection failed,
 *       loses nothing: the row is there when they next open the admin.</li>
 * </ol>
 *
 * <h2>Guarantees</h2>
 * <ul>
 *   <li><b>No duplicates</b>: (recipient, dedupe key) is unique in the database, and the insert ignores a
 *       conflict, so a retried request or a replayed webhook cannot notify twice, even concurrently.</li>
 *   <li><b>Own notifications only</b>: every read and update is scoped by the signed-in user's id, taken from
 *       the session, never from the request. Someone else's notification is "not found".</li>
 *   <li><b>Never from the browser</b>: there is no endpoint that creates a notification.</li>
 *   <li><b>Never in the way</b>: a failure here is logged and swallowed; it cannot fail an order or a payment.</li>
 * </ul>
 */
@Service
public class StaffNotificationService {

    private static final Logger log = LoggerFactory.getLogger(StaffNotificationService.class);
    static final int MAX_PAGE_SIZE = 50;

    private final NamedParameterJdbcTemplate jdbc;
    private final StaffNotificationComposer composer;
    private final StaffNotificationsHandler live;
    private final ObjectMapper mapper;
    private final AuditService audit;

    public StaffNotificationService(NamedParameterJdbcTemplate jdbc, StaffNotificationComposer composer, StaffNotificationsHandler live,
                                    ObjectMapper mapper, AuditService audit) {
        this.jdbc = jdbc;
        this.composer = composer;
        this.live = live;
        this.mapper = mapper;
        this.audit = audit;
    }

    // ------------------------------------------------------------------ creating

    /**
     * Stores the notification for every recipient, then delivers it to those who are connected.
     * Runs in its own transaction, after the audit entry (and the business change) have committed.
     *
     * @return how many notifications were stored (0 for an event that is not notified, or a duplicate)
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public int notifyStaff(AuditRecorded recorded) {
        Draft d = composer.compose(recorded).orElse(null);
        if (d == null) return 0;
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("topic", d.topic().name());
        payload.put("title", d.title());
        payload.put("body", d.body());
        payload.put("link", d.link());
        UUID actor = recorded.event().actorType() == ActorType.STAFF ? recorded.event().actorUserId() : null;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("type", d.type())
                .addValue("payload", mapper.writeValueAsString(payload))
                .addValue("relatedType", d.relatedId() == null ? null : d.relatedType())
                .addValue("relatedId", d.relatedId())
                .addValue("dedupe", d.dedupeKey())
                .addValue("permission", d.topic().permission())
                .addValue("topic", d.topic().name())
                .addValue("hasActor", actor != null)
                .addValue("actor", actor == null ? new UUID(0, 0) : actor);
        // One statement: choose the recipients and insert their rows. A row that already exists for this
        // recipient and event is skipped by the database, so this is safe to run twice or concurrently.
        List<Stored> stored = jdbc.query("""
                INSERT INTO notifications (user_id, channel, recipient, template_code, category, payload, status,
                                           related_entity_type, related_entity_id, sent_at, dedupe_key)
                SELECT r.id, 'IN_APP', 'staff', :type, 'STAFF_ALERT', CAST(:payload AS jsonb), 'SENT',
                       CAST(:relatedType AS varchar), CAST(:relatedId AS uuid), now(), :dedupe
                  FROM (SELECT DISTINCT u.id
                          FROM users u
                          JOIN staff s ON s.user_id = u.id AND s.active
                          JOIN user_roles ur ON ur.user_id = u.id
                          JOIN role_permissions rp ON rp.role_id = ur.role_id
                          JOIN permissions p ON p.id = rp.permission_id AND p.code = :permission
                         WHERE u.user_type = 'STAFF' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
                           AND (:hasActor = false OR u.id <> :actor)
                           AND NOT EXISTS (SELECT 1 FROM staff_notification_preferences sp
                                            WHERE sp.user_id = u.id AND sp.topic = :topic AND sp.enabled = false)) r
                ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
                RETURNING id, user_id, created_at""", params,
                (rs, n) -> new Stored(rs.getObject("id", UUID.class), rs.getObject("user_id", UUID.class), instant(rs, "created_at")));
        if (!stored.isEmpty()) {
            // Persist first, then deliver: the push happens only once the rows are durable.
            AfterCommit.run(() -> stored.forEach(s -> push(s, d)));
        }
        return stored.size();
    }

    private record Stored(UUID id, UUID userId, Instant createdAt) {
    }

    private void push(Stored s, Draft d) {
        try {
            if (!live.isConnected(s.userId())) return;
            live.send(s.userId(), new StaffNotificationDto(s.id(), d.topic().name(), d.type(), d.title(), d.body(), d.link(), s.createdAt(), null),
                    unreadCount(s.userId(), null));
        } catch (RuntimeException e) {
            // The notification is stored; the staff member will see it on the next refresh.
            log.warn("live delivery of notification {} failed: {}", s.id(), e.getMessage());
        }
    }

    // ------------------------------------------------------------------ reading (own notifications only)

    /** A staff member's in-app notifications, newest first, limited to topics their role may still see. */
    @Transactional(readOnly = true)
    public NotificationPage list(AuthPrincipal staff, boolean unreadOnly, int page, int size) {
        int pageSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        int pageIndex = Math.max(page, 0);
        List<String> topics = topics(staff);
        if (topics.isEmpty()) return new NotificationPage(List.of(), 0, pageIndex, pageSize, 0, 0);
        MapSqlParameterSource params = new MapSqlParameterSource("user", staff.userId())
                .addValue("topics", topics).addValue("limit", pageSize).addValue("offset", (long) pageIndex * pageSize);
        String where = " FROM notifications WHERE user_id = :user AND channel = 'IN_APP' AND payload ->> 'topic' IN (:topics)"
                + (unreadOnly ? " AND read_at IS NULL" : "");
        Long total = jdbc.queryForObject("SELECT count(*)" + where, params, Long.class);
        long count = total == null ? 0 : total;
        List<StaffNotificationDto> rows = jdbc.query("SELECT id, template_code, payload, created_at, read_at" + where
                + " ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset", params, mapperOf());
        return new NotificationPage(rows, unreadCount(staff.userId(), topics), pageIndex, pageSize,
                (int) Math.ceil(count / (double) pageSize), count);
    }

    @Transactional(readOnly = true)
    public long unreadCount(AuthPrincipal staff) {
        List<String> topics = topics(staff);
        return topics.isEmpty() ? 0 : unreadCount(staff.userId(), topics);
    }

    /** @param topics the topics to count, or null for every topic (used for the live badge right after a delivery) */
    private long unreadCount(UUID userId, List<String> topics) {
        MapSqlParameterSource params = new MapSqlParameterSource("user", userId)
                .addValue("topics", topics == null ? Arrays.stream(StaffNotificationTopic.values()).map(Enum::name).toList() : topics);
        Long n = jdbc.queryForObject("""
                SELECT count(*) FROM notifications
                 WHERE user_id = :user AND channel = 'IN_APP' AND read_at IS NULL AND payload ->> 'topic' IN (:topics)""", params, Long.class);
        return n == null ? 0 : n;
    }

    // ------------------------------------------------------------------ read state

    /** Marks one of the staff member's own notifications as read. Another person's notification does not exist for them. */
    @Transactional
    public long markRead(AuthPrincipal staff, UUID id) {
        int found = jdbc.queryForObject("SELECT count(*) FROM notifications WHERE id = :id AND user_id = :user AND channel = 'IN_APP'",
                Map.of("id", id, "user", staff.userId()), Integer.class);
        if (found == 0) throw ApiException.notFound("Notification");
        jdbc.update("""
                UPDATE notifications SET read_at = now(), status = 'READ', version = version + 1
                 WHERE id = :id AND user_id = :user AND channel = 'IN_APP' AND read_at IS NULL""", Map.of("id", id, "user", staff.userId()));
        return unreadCount(staff);
    }

    @Transactional
    public long markAllRead(AuthPrincipal staff) {
        jdbc.update("""
                UPDATE notifications SET read_at = now(), status = 'READ', version = version + 1
                 WHERE user_id = :user AND channel = 'IN_APP' AND read_at IS NULL""", Map.of("user", staff.userId()));
        return 0;
    }

    // ------------------------------------------------------------------ preferences (own)

    /** Every topic, whether this staff member's role can receive it, and whether they have it switched on (default: on). */
    @Transactional(readOnly = true)
    public List<PreferenceDto> preferences(AuthPrincipal staff) {
        Map<String, Boolean> saved = new LinkedHashMap<>();
        jdbc.query("SELECT topic, enabled FROM staff_notification_preferences WHERE user_id = :user", Map.of("user", staff.userId()),
                (rs) -> { saved.put(rs.getString("topic"), rs.getBoolean("enabled")); });
        List<PreferenceDto> out = new ArrayList<>();
        for (StaffNotificationTopic t : StaffNotificationTopic.values()) {
            out.add(new PreferenceDto(t.name(), saved.getOrDefault(t.name(), true), staff.hasPermission(t.permission())));
        }
        return out;
    }

    @Transactional
    public List<PreferenceDto> updatePreferences(AuthPrincipal staff, List<PreferenceChange> changes) {
        Map<String, Boolean> requested = new LinkedHashMap<>();
        for (int i = 0; i < changes.size(); i++) {
            PreferenceChange c = changes.get(i);
            StaffNotificationTopic topic = StaffNotificationTopic.valueOf(c.topic());
            if (!staff.hasPermission(topic.permission())) {
                throw new FieldValidationException("preferences[" + i + "].topic", "Your role does not receive this kind of notification.");
            }
            requested.put(topic.name(), c.enabled());
        }
        requested.forEach((topic, enabled) -> jdbc.update("""
                INSERT INTO staff_notification_preferences (user_id, topic, enabled) VALUES (:user, :topic, :enabled)
                ON CONFLICT (user_id, topic) DO UPDATE SET enabled = EXCLUDED.enabled, version = staff_notification_preferences.version + 1""",
                new MapSqlParameterSource("user", staff.userId()).addValue("topic", topic).addValue("enabled", enabled)));
        AuditService.AuditEvent e = AuditService.AuditEvent.of(AuditActions.NOTIFICATION_PREFERENCES_UPDATED, ActorType.STAFF, staff.userId(),
                "staff_notification_preferences", null, new LinkedHashMap<>(requested));
        AfterCommit.run(() -> audit.record(e));
        return preferences(staff);
    }

    // ------------------------------------------------------------------ helpers

    /** Topics this staff member's role can receive right now. */
    private static List<String> topics(AuthPrincipal staff) {
        return Arrays.stream(StaffNotificationTopic.values()).filter(t -> staff.hasPermission(t.permission())).map(Enum::name).toList();
    }

    private RowMapper<StaffNotificationDto> mapperOf() {
        return (rs, n) -> {
            JsonNode payload = mapper.readTree(rs.getString("payload"));
            return new StaffNotificationDto(rs.getObject("id", UUID.class), text(payload, "topic"), rs.getString("template_code"),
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
