package in.caffinogrand.api.common.config;

import in.caffinogrand.api.common.security.JsonSecurityResponses;
import in.caffinogrand.api.common.security.SessionExpiryFilter;
import in.caffinogrand.api.common.security.SpaCsrfTokenRequestHandler;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.header.writers.DelegatingRequestMatcherHeaderWriter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.time.Clock;
import java.time.Duration;
import java.util.List;

/**
 * Security configuration.
 *
 * <ul>
 *   <li>Authentication: server-side sessions in Redis (Spring Session) with an HttpOnly, SameSite=Lax
 *       cookie (Secure in production). No tokens in browser storage.</li>
 *   <li>CSRF: cookie-to-header (XSRF-TOKEN cookie → X-XSRF-TOKEN header) on every state-changing request.</li>
 *   <li>Authorisation: deny by default; URL rules by account type, method rules by permission
 *       ({@code @PreAuthorize("hasAuthority('staff.manage')")}).</li>
 *   <li>Errors: JSON 401/403 in the standard response format.</li>
 * </ul>
 */
@Configuration(proxyBeanMethods = false)
@EnableMethodSecurity
@EnableConfigurationProperties({CaffinoProperties.class, AuthProperties.class, SmsProperties.class, OrderingProperties.class})
public class SecurityConfig {

    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http, JsonSecurityResponses responses,
                                    SecurityContextRepository contextRepository,
                                    CsrfTokenRepository csrfTokenRepository, Clock clock) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfTokenRepository)
                        .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler())
                        // Razorpay webhooks carry no session or CSRF token; the HMAC signature authenticates them.
                        .ignoringRequestMatchers(PathPatternRequestMatcher.pathPattern(HttpMethod.POST, "/api/v1/webhooks/razorpay")))
                .securityContext(sc -> sc.securityContextRepository(contextRepository))
                .sessionManagement(s -> s
                        .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
                        // Fixation protection is done explicitly in SessionManager.establish().
                        .sessionFixation(f -> f.none()))
                .requestCache(rc -> rc.disable())
                .httpBasic(b -> b.disable())
                .formLogin(f -> f.disable())
                .logout(l -> l.disable())
                .exceptionHandling(e -> e
                        .authenticationEntryPoint(responses.entryPoint())
                        .accessDeniedHandler(responses.accessDeniedHandler()))
                .headers(h -> h
                        .contentTypeOptions(Customizer.withDefaults())
                        .frameOptions(f -> f.deny())
                        .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000))
                        .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(
                                PathPatternRequestMatcher.pathPattern("/api/**"),
                                new StaticHeadersWriter("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"))))
                .addFilterAfter(new SessionExpiryFilter(clock, responses), SecurityContextHolderFilter.class)
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        // Public
                        .requestMatchers("/api/v1/public/**").permitAll()
                        // Payment provider webhooks (signature-verified in the handler)
                        .requestMatchers(HttpMethod.POST, "/api/v1/webhooks/razorpay").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/csrf").permitAll()
                        // Cart pricing works for guests too (coupons need a customer session).
                        .requestMatchers(HttpMethod.POST, "/api/v1/cart/quote", "/api/v1/cart/offers").permitAll()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/auth/customer/request-otp",
                                "/api/v1/auth/customer/verify-otp",
                                "/api/v1/auth/staff/login").permitAll()
                        // Customers
                        .requestMatchers("/api/v1/auth/customer/**", "/api/v1/customers/**").hasRole("CUSTOMER")
                        // Staff (fine-grained permissions are checked on each method)
                        .requestMatchers("/api/v1/auth/staff/**", "/api/v1/admin/**").hasRole("STAFF")
                        // Live order updates (WebSocket): any logged-in user; the handler checks ownership / permission.
                        .requestMatchers("/ws/orders").authenticated()
                        // Staff notifications (WebSocket): staff sessions only; the handler sends each person only their own.
                        .requestMatchers("/ws/notifications").hasRole("STAFF")
                        // Infrastructure
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                        .requestMatchers("/error").permitAll()
                        .anyRequest().denyAll());
        return http.build();
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    /**
     * XSRF-TOKEN cookie, readable by the frontend's JavaScript (it holds no credential; it only
     * proves the request came from our own pages).
     */
    @Bean
    CsrfTokenRepository csrfTokenRepository(@Value("${server.servlet.session.cookie.secure:true}") boolean secure) {
        CookieCsrfTokenRepository repo = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repo.setCookiePath("/");
        repo.setCookieCustomizer(c -> c.secure(secure).sameSite("Lax"));
        return repo;
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(CaffinoProperties props) {
        CorsConfiguration cfg = new CorsConfiguration();
        cfg.setAllowedOrigins(props.cors().allowedOrigins());
        cfg.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cfg.setAllowedHeaders(List.of("Content-Type", "X-XSRF-TOKEN", "X-Requested-With", "X-Request-Id", "Idempotency-Key"));
        cfg.setExposedHeaders(List.of("Retry-After"));
        cfg.setAllowCredentials(true);
        cfg.setMaxAge(Duration.ofHours(1));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", cfg);
        return source;
    }

    /** Delegating encoder: new hashes are BCrypt ("{bcrypt}..."); the prefix allows later upgrades. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    /** Stops Spring Boot creating a default user with a generated password. Login is handled by the auth module. */
    @Bean
    UserDetailsService userDetailsService() {
        return username -> {
            throw new UsernameNotFoundException("Not used");
        };
    }
}
