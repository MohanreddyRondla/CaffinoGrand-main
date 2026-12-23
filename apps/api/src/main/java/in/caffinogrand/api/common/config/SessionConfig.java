package in.caffinogrand.api.common.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

/**
 * Session cookie, defined explicitly so it is identical in every environment (Spring Boot only
 * applies server.servlet.session.cookie.* to Spring Session when an embedded server is present).
 *
 * <p>CG_SESSION: HttpOnly (not readable by JavaScript), SameSite=Lax (not sent on cross-site
 * POSTs), Secure in production (HTTPS only), path "/", no Max-Age (a browser-session cookie; the
 * server decides when the session ends).
 */
@Configuration(proxyBeanMethods = false)
public class SessionConfig {

    @Bean
    CookieSerializer cookieSerializer(
            @Value("${server.servlet.session.cookie.name:CG_SESSION}") String name,
            @Value("${server.servlet.session.cookie.secure:true}") boolean secure,
            @Value("${server.servlet.session.cookie.same-site:lax}") String sameSite) {
        DefaultCookieSerializer serializer = new DefaultCookieSerializer();
        serializer.setCookieName(name);
        serializer.setUseHttpOnlyCookie(true);
        serializer.setUseSecureCookie(secure);
        serializer.setSameSite(Character.toUpperCase(sameSite.charAt(0)) + sameSite.substring(1).toLowerCase());
        serializer.setCookiePath("/");
        return serializer;
    }
}
