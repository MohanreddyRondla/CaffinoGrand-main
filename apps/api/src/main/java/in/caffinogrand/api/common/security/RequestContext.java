package in.caffinogrand.api.common.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Optional;

/**
 * Client details for rate limiting and audit logs. The IP comes from {@code getRemoteAddr()}, which
 * honours X-Forwarded-For only through Spring's ForwardedHeaderFilter
 * ({@code server.forward-headers-strategy=framework}). In production Nginx must overwrite that
 * header, never append a client-supplied one.
 */
public final class RequestContext {

    private RequestContext() {
    }

    public static Optional<HttpServletRequest> current() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            return Optional.of(attrs.getRequest());
        }
        return Optional.empty();
    }

    public static String clientIp() {
        return current().map(HttpServletRequest::getRemoteAddr).orElse("unknown");
    }

    public static String userAgent() {
        return current().map(r -> r.getHeader("User-Agent"))
                .map(ua -> ua.length() > 500 ? ua.substring(0, 500) : ua)
                .orElse(null);
    }

    public static String requestId() {
        return current().map(r -> r.getHeader("X-Request-Id"))
                .filter(id -> id.matches("[A-Za-z0-9._-]{1,64}"))
                .orElse(null);
    }
}
