package in.caffinogrand.api.common.security;

import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.io.Serial;
import java.util.ArrayList;
import java.util.List;

/**
 * Authentication stored in the session. Authorities:
 * <ul>
 *   <li>{@code ROLE_CUSTOMER} or {@code ROLE_STAFF}: the account type, used for URL rules;</li>
 *   <li>{@code ROLE_<code>} for each role (e.g. ROLE_OWNER);</li>
 *   <li>each permission code as-is (e.g. {@code staff.manage}), used with {@code hasAuthority(...)}.</li>
 * </ul>
 * {@link #getName()} is the user id, which Spring Session indexes so that all sessions of a user
 * can be found and revoked.
 */
public class CaffinoAuthentication extends AbstractAuthenticationToken {

    @Serial
    private static final long serialVersionUID = 1L;

    private final AuthPrincipal principal;

    public CaffinoAuthentication(AuthPrincipal principal) {
        super(authorities(principal));
        this.principal = principal;
        setAuthenticated(true);
    }

    private static List<GrantedAuthority> authorities(AuthPrincipal p) {
        List<GrantedAuthority> list = new ArrayList<>();
        list.add(new SimpleGrantedAuthority("ROLE_" + p.userType().name()));
        p.roles().forEach(r -> list.add(new SimpleGrantedAuthority("ROLE_" + r)));
        p.permissions().forEach(perm -> list.add(new SimpleGrantedAuthority(perm)));
        return list;
    }

    @Override
    public Object getCredentials() {
        return "";
    }

    @Override
    public AuthPrincipal getPrincipal() {
        return principal;
    }

    @Override
    public String getName() {
        return principal.userId().toString();
    }
}
