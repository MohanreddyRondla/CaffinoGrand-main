package in.caffinogrand.api.common.security;

import in.caffinogrand.api.common.config.AuthProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.UUID;

/**
 * Creates and destroys login sessions. Sessions live in Redis (Spring Session, indexed repository);
 * the browser only holds the HttpOnly session cookie.
 */
@Component
public class SessionManager {

    /** Epoch millis after which the session is no longer valid, whatever the activity. */
    public static final String ABSOLUTE_EXPIRY_ATTR = "cg.auth.absoluteExpiry";

    private static final Logger log = LoggerFactory.getLogger(SessionManager.class);

    private final SecurityContextRepository contextRepository;
    private final CsrfTokenRepository csrfTokenRepository;
    private final FindByIndexNameSessionRepository<? extends Session> sessions;
    private final AuthProperties props;
    private final Clock clock;
    private final SecurityContextHolderStrategy holder = SecurityContextHolder.getContextHolderStrategy();

    public SessionManager(SecurityContextRepository contextRepository, CsrfTokenRepository csrfTokenRepository,
                          FindByIndexNameSessionRepository<? extends Session> sessions, AuthProperties props, Clock clock) {
        this.contextRepository = contextRepository;
        this.csrfTokenRepository = csrfTokenRepository;
        this.sessions = sessions;
        this.props = props;
        this.clock = clock;
    }

    /**
     * Starts a fresh session for the principal. Any existing session is discarded first, so the
     * session id always changes at login (session-fixation protection). The CSRF token is rotated too.
     */
    public void establish(AuthPrincipal principal, HttpServletRequest request, HttpServletResponse response) {
        HttpSession old = request.getSession(false);
        if (old != null) {
            old.invalidate();
        }
        AuthProperties.Session policy = principal.isStaff() ? props.staffSession() : props.customerSession();
        HttpSession session = request.getSession(true);
        session.setMaxInactiveInterval(toSeconds(policy.idleTimeout()));
        session.setAttribute(ABSOLUTE_EXPIRY_ATTR, clock.millis() + policy.absoluteTimeout().toMillis());

        SecurityContext context = holder.createEmptyContext();
        context.setAuthentication(new CaffinoAuthentication(principal));
        holder.setContext(context);
        contextRepository.saveContext(context, request, response);

        rotateCsrfToken(request, response);
    }

    /**
     * Issues a new CSRF token in the same response, so a token seen before login is useless after
     * it and the next state-changing request works without an extra round trip.
     */
    private void rotateCsrfToken(HttpServletRequest request, HttpServletResponse response) {
        csrfTokenRepository.saveToken(csrfTokenRepository.generateToken(request), request, response);
    }

    /** Ends the current session (logout). */
    public void terminate(HttpServletRequest request, HttpServletResponse response) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        holder.clearContext();
        rotateCsrfToken(request, response);
    }

    /**
     * Revokes every session of a user: used on deactivation, lockout, role change and password
     * change, so stale permissions can never be used.
     *
     * @return number of sessions removed
     */
    public int revokeAll(UUID userId) {
        var found = sessions.findByPrincipalName(userId.toString());
        found.keySet().forEach(sessions::deleteById);
        if (!found.isEmpty()) {
            log.info("Revoked {} session(s) for user {}", found.size(), userId);
        }
        return found.size();
    }

    private static int toSeconds(Duration d) {
        return (int) Math.min(Integer.MAX_VALUE, d.toSeconds());
    }
}
