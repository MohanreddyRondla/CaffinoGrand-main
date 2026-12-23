package in.caffinogrand.api.orders.realtime;

import in.caffinogrand.api.common.config.CaffinoProperties;
import in.caffinogrand.api.notifications.staff.StaffNotificationsHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

/**
 * Registers {@code /ws/orders} (live order updates) and {@code /ws/notifications} (staff notifications,
 * Phase 10). Only the configured site origins may open them (the same list as CORS), which blocks
 * cross-site WebSocket hijacking with the session cookie.
 */
@Configuration(proxyBeanMethods = false)
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final OrderUpdatesHandler handler;
    private final StaffNotificationsHandler notifications;
    private final CaffinoProperties props;

    public WebSocketConfig(OrderUpdatesHandler handler, StaffNotificationsHandler notifications, CaffinoProperties props) {
        this.handler = handler;
        this.notifications = notifications;
        this.props = props;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = props.cors().allowedOrigins().toArray(String[]::new);
        registry.addHandler(handler, "/ws/orders").setAllowedOrigins(origins);
        registry.addHandler(notifications, "/ws/notifications").setAllowedOrigins(origins);
    }
}
