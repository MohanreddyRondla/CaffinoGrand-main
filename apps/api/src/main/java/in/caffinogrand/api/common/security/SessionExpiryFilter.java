package in.caffinogrand.api.common.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Clock;

/**
 * Enforces the absolute session lifetime (the idle timeout is enforced by Spring Session). An
 * expired session is destroyed and the request gets 401 SESSION_EXPIRED.
 */
public class SessionExpiryFilter extends OncePerRequestFilter {

    private final Clock clock;
    private final JsonSecurityResponses responses;

    public SessionExpiryFilter(Clock clock, JsonSecurityResponses responses) {
        this.clock = clock;
        this.responses = responses;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(SessionManager.ABSOLUTE_EXPIRY_ATTR) instanceof Long expiry
                && clock.millis() >= expiry) {
            session.invalidate();
            SecurityContextHolder.clearContext();
            responses.write(response, HttpServletResponse.SC_UNAUTHORIZED, "SESSION_EXPIRED",
                    "Your session has expired. Please log in again.");
            return;
        }
        chain.doFilter(request, response);
    }
}
