package in.caffinogrand.api.web;

import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CaffinoAuthentication;
import in.caffinogrand.api.notifications.staff.StaffNotificationsHandler;
import in.caffinogrand.api.notifications.web.NotificationDtos.StaffNotificationDto;
import in.caffinogrand.api.users.domain.UserType;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The notification WebSocket: only staff may connect, a notification reaches only the connections of
 * the staff member it was stored for, clients cannot send or subscribe to anything, and a broken
 * connection never raises an error (the stored notification is what counts).
 */
class StaffNotificationsHandlerTest {

    private final StaffNotificationsHandler handler = new StaffNotificationsHandler(JsonMapper.builder().build());

    private static WebSocketSession session(String id, AuthPrincipal principal) {
        WebSocketSession s = mock(WebSocketSession.class);
        when(s.getId()).thenReturn(id);
        when(s.isOpen()).thenReturn(true);
        when(s.getPrincipal()).thenReturn(principal == null ? null : new CaffinoAuthentication(principal));
        return s;
    }

    private static AuthPrincipal staff(UUID userId) {
        return new AuthPrincipal(userId, UserType.STAFF, UUID.randomUUID(), "Ravi", "ravi@caffino.test", List.of("MANAGER"), List.of("orders.view"));
    }

    private static AuthPrincipal customer() {
        return new AuthPrincipal(UUID.randomUUID(), UserType.CUSTOMER, UUID.randomUUID(), "Asha", "+91******10", List.of("CUSTOMER"), List.of());
    }

    private static StaffNotificationDto notification() {
        return new StaffNotificationDto(UUID.randomUUID(), "ORDERS", "order.placed", "New order #41", "Self pickup · 3 items · ₹540 · Pay at pickup",
                "/admin/orders", Instant.parse("2026-11-16T06:30:00Z"), null);
    }

    @Test
    void onlyStaffConnectAndANotificationReachesOnlyItsRecipient() throws Exception {
        UUID ravi = UUID.randomUUID();
        UUID meena = UUID.randomUUID();
        WebSocketSession raviDesktop = session("r1", staff(ravi));
        WebSocketSession raviPhone = session("r2", staff(ravi));
        WebSocketSession meenaSocket = session("m", staff(meena));
        WebSocketSession customerSocket = session("c", customer());
        WebSocketSession anonymous = session("x", null);
        for (WebSocketSession s : List.of(raviDesktop, raviPhone, meenaSocket, customerSocket, anonymous)) {
            handler.afterConnectionEstablished(s);
        }
        verify(customerSocket).close(CloseStatus.POLICY_VIOLATION);
        verify(anonymous).close(CloseStatus.POLICY_VIOLATION);
        assertThat(handler.connections()).isEqualTo(3);
        assertThat(handler.isConnected(ravi)).isTrue();
        assertThat(handler.isConnected(UUID.randomUUID())).isFalse();

        handler.send(ravi, notification(), 4);

        // hello + the notification on both of Ravi's connections; only hello for Meena; nothing for the others.
        verify(raviDesktop, times(2)).sendMessage(any(TextMessage.class));
        verify(raviPhone, times(2)).sendMessage(any(TextMessage.class));
        verify(meenaSocket, times(1)).sendMessage(any(TextMessage.class));
        verify(customerSocket, never()).sendMessage(any(TextMessage.class));
        verify(anonymous, never()).sendMessage(any(TextMessage.class));

        ArgumentCaptor<TextMessage> captor = ArgumentCaptor.forClass(TextMessage.class);
        verify(raviDesktop, times(2)).sendMessage(captor.capture());
        String payload = captor.getAllValues().get(1).getPayload();
        assertThat(payload).contains("\"type\":\"notification.created\"", "\"unread\":4", "\"title\":\"New order #41\"", "\"link\":\"/admin/orders\"");
    }

    @Test
    void clientsCannotSendAnythingOrChooseADestination() throws Exception {
        UUID ravi = UUID.randomUUID();
        UUID meena = UUID.randomUUID();
        WebSocketSession raviSocket = session("r", staff(ravi));
        WebSocketSession meenaSocket = session("m", staff(meena));
        handler.afterConnectionEstablished(raviSocket);
        handler.afterConnectionEstablished(meenaSocket);

        // Whatever a client sends (a fake notification, a "subscribe" to someone else) is ignored.
        handler.handleMessage(raviSocket, new TextMessage("{\"type\":\"subscribe\",\"userId\":\"" + meena + "\"}"));
        handler.handleMessage(raviSocket, new TextMessage("{\"type\":\"notification.created\",\"notification\":{\"title\":\"Fake\"}}"));
        handler.send(meena, notification(), 1);

        verify(raviSocket, times(1)).sendMessage(any(TextMessage.class));   // only its own hello
        verify(meenaSocket, times(2)).sendMessage(any(TextMessage.class));
    }

    @Test
    void aBrokenConnectionIsDroppedQuietly() throws Exception {
        UUID ravi = UUID.randomUUID();
        WebSocketSession closed = session("r1", staff(ravi));
        WebSocketSession failing = session("r2", staff(ravi));
        handler.afterConnectionEstablished(closed);
        handler.afterConnectionEstablished(failing);
        when(closed.isOpen()).thenReturn(false);
        doThrow(new IOException("connection reset")).when(failing).sendMessage(any(TextMessage.class));

        handler.send(ravi, notification(), 1);           // must not throw: the stored row is what counts

        assertThat(handler.connections()).isZero();
        assertThat(handler.isConnected(ravi)).isFalse();
        handler.send(ravi, notification(), 2);           // nobody connected: still fine
    }
}
