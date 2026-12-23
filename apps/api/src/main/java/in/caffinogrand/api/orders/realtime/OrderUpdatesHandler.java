package in.caffinogrand.api.orders.realtime;

import in.caffinogrand.api.common.security.AuthPrincipal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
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
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Live order updates over a plain WebSocket at {@code /ws/orders}.
 *
 * <ul>
 *   <li>The handshake is an authenticated request (session cookie) from an allowed origin.</li>
 *   <li>A customer receives events only for their own orders; staff with {@code orders.view} receive
 *       every board event. Anyone else is disconnected.</li>
 *   <li>Messages carry only the order number and statuses. Clients re-read details through the
 *       REST API, which applies the usual checks; if the socket drops, clients keep polling.</li>
 *   <li>Incoming messages are ignored (the channel is server → client only).</li>
 * </ul>
 */
@Component
public class OrderUpdatesHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(OrderUpdatesHandler.class);

    private record Subscriber(WebSocketSession session, UUID customerId, boolean staff) {
    }

    private final Map<String, Subscriber> subscribers = new ConcurrentHashMap<>();
    private final ObjectMapper mapper;

    public OrderUpdatesHandler(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        AuthPrincipal p = principal(session);
        if (p == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        boolean staff = p.isStaff() && p.hasPermission("orders.view");
        if (!staff && !p.isCustomer()) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        WebSocketSession safe = new ConcurrentWebSocketSessionDecorator(session, 5_000, 64 * 1024);
        subscribers.put(session.getId(), new Subscriber(safe, p.isCustomer() ? p.profileId() : null, staff));
        send(safe, Map.of("type", "hello", "audience", staff ? "staff" : "customer"));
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

    @EventListener
    public void onOrderEvent(OrderEvent e) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "order.updated");
        body.put("kind", e.kind());
        body.put("orderNumber", e.orderNumber());
        body.put("status", e.status());
        body.put("paymentStatus", e.paymentStatus());
        for (Subscriber s : subscribers.values()) {
            if (s.staff() || (s.customerId() != null && s.customerId().equals(e.customerId()))) {
                send(s.session(), body);
            }
        }
    }

    /** Number of open connections (for tests and diagnostics). */
    public int connections() {
        return subscribers.size();
    }

    Set<String> sessionIds() {
        return subscribers.keySet();
    }

    private void send(WebSocketSession session, Map<String, ?> body) {
        if (!session.isOpen()) {
            subscribers.remove(session.getId());
            return;
        }
        try {
            session.sendMessage(new TextMessage(mapper.writeValueAsString(body)));
        } catch (IOException | RuntimeException ex) {
            log.debug("dropping websocket {}: {}", session.getId(), ex.getMessage());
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
