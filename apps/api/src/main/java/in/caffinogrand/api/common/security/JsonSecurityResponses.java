package in.caffinogrand.api.common.security;

import in.caffinogrand.api.common.api.ApiResponse;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;

/**
 * Writes security failures in the standard {@link ApiResponse} format.
 *
 * <ul>
 *   <li>401 UNAUTHENTICATED: no session.</li>
 *   <li>401 SESSION_EXPIRED: the browser sent a session cookie that is no longer valid (idle or
 *       absolute timeout, logout elsewhere, or revoked). The frontend shows "session expired".</li>
 *   <li>403 CSRF_INVALID: missing or wrong X-XSRF-TOKEN header.</li>
 *   <li>403 FORBIDDEN: logged in but lacking the permission.</li>
 * </ul>
 */
@Component
public class JsonSecurityResponses {

    private final ObjectMapper mapper;

    public JsonSecurityResponses(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public AuthenticationEntryPoint entryPoint() {
        return (request, response, ex) -> {
            boolean expired = request.getRequestedSessionId() != null && !request.isRequestedSessionIdValid();
            if (expired) {
                write(response, 401, "SESSION_EXPIRED", "Your session has expired. Please log in again.");
            } else {
                write(response, 401, "UNAUTHENTICATED", "Please log in to continue.");
            }
        };
    }

    public AccessDeniedHandler accessDeniedHandler() {
        return (request, response, ex) -> handleDenied(response, ex);
    }

    private void handleDenied(HttpServletResponse response, AccessDeniedException ex) throws IOException {
        if (ex instanceof CsrfException) {
            write(response, 403, "CSRF_INVALID", "Your security token is missing or has expired. Please refresh the page.");
        } else {
            write(response, 403, "FORBIDDEN", "You do not have access to this resource.");
        }
    }

    public void write(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setHeader("Cache-Control", "no-store");
        mapper.writeValue(response.getOutputStream(), ApiResponse.failure(code, message));
    }
}
