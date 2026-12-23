package in.caffinogrand.api.notifications.staff;

import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.notifications.web.NotificationDtos.StaffNotificationDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Live delivery of staff notifications over a plain WebSocket at {@code /ws/notifications}, built the
 * same way as the existing {@code /ws/orders} channel.
 *
 * <ul>
 *   <li>The handshake is an authenticated request (session cookie) from an allowed origin; only staff
 *       may connect, anyone else is disconnected.</li>
 *   <li>There are no subscriptions and no destinations a client could choose: each connection belongs
 *       to the user of its session, and a notification is sent only to the connections of the staff
 *       member it was stored for.</li>
 *   <li>Incoming messages are ignored (server → client only).</li>
 *   <li>Delivery is best effort on top of the stored rows: a closed or failed socket loses nothing,
 *       and on (re)connect the client reads its unread count and list through the REST API.</li>
 * </ul>
 */
@Component
public class StaffNotificationsHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(StaffNotificationsHandler.class);

    private record Subscriber(WebSocketSession session, UUID userId) {
    }

    private final Map<String, Subscriber> subscribers = new ConcurrentHashMap<>();
    private final ObjectMapper mapper;

    public StaffNotificationsHandler(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        AuthPrincipal p = principal(session);
        if (p == null || !p.isStaff()) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        WebSocketSession safe = new ConcurrentWebSocketSessionDecorator(session, 5_000, 64 * 1024);
        subscribers.put(session.getId(), new Subscriber(safe, p.userId()));
        write(safe, Map.of("type", "hello"));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        // Server → client only.
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        subscribers.remove(session.getId());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        subscribers.remove(session.getId());
    }

    public boolean isConnected(UUID userId) {
        return subscribers.values().stream().anyMatch(s -> s.userId().equals(userId));
    }

    /** Sends a stored notification, with the recipient's new unread count, to every open connection of that staff member. */
    public void send(UUID userId, StaffNotificationDto notification, long unread) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "notification.created");
        body.put("notification", notification);
        body.put("unread", unread);
        for (Subscriber s : subscribers.values()) {
            if (s.userId().equals(userId)) write(s.session(), body);
        }
    }

    /** Number of open connections (for tests and diagnostics). */
    public int connections() {
        return subscribers.size();
    }

    private void write(WebSocketSession session, Map<String, ?> body) {
        if (!session.isOpen()) {
            subscribers.remove(session.getId());
            return;
        }
        try {
            session.sendMessage(new TextMessage(mapper.writeValueAsString(body)));
        } catch (IOException | RuntimeException ex) {
            log.debug("dropping notification websocket {}: {}", session.getId(), ex.getMessage());
            subscribers.remove(session.getId());
        }
    }

    private static AuthPrincipal principal(WebSocketSession session) {
        if (session.getPrincipal() instanceof Authentication auth && auth.isAuthenticated()
                && auth.getPrincipal() instanceof AuthPrincipal p) {
            return p;
        }
        return null;
    }
}
