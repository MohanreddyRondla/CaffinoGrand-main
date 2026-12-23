package in.caffinogrand.api.common.security;

import in.caffinogrand.api.common.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;

/** Access to the authenticated user from services and controllers. */
public final class CurrentUser {

    private CurrentUser() {
    }

    public static Optional<AuthPrincipal> find() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthPrincipal p) {
            return Optional.of(p);
        }
        return Optional.empty();
    }

    public static AuthPrincipal require() {
        return find().orElseThrow(() ->
                new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "Please log in to continue."));
    }

    /** The customer profile id of the logged-in customer. Every "own data" query must filter by it. */
    public static AuthPrincipal requireCustomer() {
        AuthPrincipal p = require();
        if (!p.isCustomer()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "This area is for customers.");
        }
        return p;
    }

    public static AuthPrincipal requireStaff() {
        AuthPrincipal p = require();
        if (!p.isStaff()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "This area is for staff.");
        }
        return p;
    }
}
