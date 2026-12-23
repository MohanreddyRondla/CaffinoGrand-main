package in.caffinogrand.api.web;

import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CaffinoAuthentication;
import in.caffinogrand.api.orders.realtime.OrderEvent;
import in.caffinogrand.api.orders.realtime.OrderUpdatesHandler;
import in.caffinogrand.api.users.domain.UserType;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Live updates reach only the order's customer and staff who may view the board, and carry no personal data. */
class OrderUpdatesHandlerTest {

    private final OrderUpdatesHandler handler = new OrderUpdatesHandler(JsonMapper.builder().build());

    private static WebSocketSession session(String id, AuthPrincipal principal) {
        WebSocketSession s = mock(WebSocketSession.class);
        when(s.getId()).thenReturn(id);
        when(s.isOpen()).thenReturn(true);
        when(s.getPrincipal()).thenReturn(principal == null ? null : new CaffinoAuthentication(principal));
        return s;
    }

    private static AuthPrincipal customer(UUID id) {
        return new AuthPrincipal(UUID.randomUUID(), UserType.CUSTOMER, id, "Asha", "+91******10", List.of("CUSTOMER"), List.of("customer.orders.place"));
    }

    private static AuthPrincipal staff(String... permissions) {
        return new AuthPrincipal(UUID.randomUUID(), UserType.STAFF, UUID.randomUUID(), "Ravi", "ravi@caffino.test", List.of("KITCHEN_STAFF"), List.of(permissions));
    }

    @Test
    void eventsAreRoutedByOwnershipAndPermission() throws Exception {
        UUID alice = UUID.randomUUID();
        UUID bob = UUID.randomUUID();
        WebSocketSession aliceSocket = session("a", customer(alice));
        WebSocketSession bobSocket = session("b", customer(bob));
        WebSocketSession kitchenSocket = session("k", staff("orders.view"));
        WebSocketSession noPermission = session("x", staff("menu.view"));
        WebSocketSession anonymous = session("y", null);
        for (WebSocketSession s : List.of(aliceSocket, bobSocket, kitchenSocket, noPermission, anonymous)) {
            handler.afterConnectionEstablished(s);
        }
        verify(noPermission).close(CloseStatus.POLICY_VIOLATION);
        verify(anonymous).close(CloseStatus.POLICY_VIOLATION);
        assertThat(handler.connections()).isEqualTo(3);

        handler.onOrderEvent(new OrderEvent("STATUS_CHANGED", UUID.randomUUID(), 1042, alice, "READY", "UNPAID"));

        // hello + the event for Alice and the kitchen; only hello for Bob.
        verify(aliceSocket, times(2)).sendMessage(any(TextMessage.class));
        verify(kitchenSocket, times(2)).sendMessage(any(TextMessage.class));
        verify(bobSocket, times(1)).sendMessage(any(TextMessage.class));
        verify(noPermission, never()).sendMessage(any(TextMessage.class));

        var captor = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
        verify(aliceSocket, times(2)).sendMessage(captor.capture());
        String payload = captor.getAllValues().get(1).getPayload();
        assertThat(payload).contains("\"orderNumber\":1042", "\"status\":\"READY\"").doesNotContain(alice.toString(), "Asha", "+91");

        handler.afterConnectionClosed(aliceSocket, CloseStatus.NORMAL);
        assertThat(handler.connections()).isEqualTo(2);
    }
}
