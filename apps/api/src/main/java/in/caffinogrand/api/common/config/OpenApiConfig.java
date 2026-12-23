package in.caffinogrand.api.common.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
public class OpenApiConfig {

    @Bean
    OpenAPI caffinoOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("Caffino Grand API")
                        .version("v1")
                        .description("""
                                REST API for the Caffino Grand ordering, booking and management platform.

                                **Authentication**: session cookie `CG_SESSION` (HttpOnly), set by
                                `/api/v1/auth/customer/verify-otp` or `/api/v1/auth/staff/login`.

                                **CSRF**: call `GET /api/v1/auth/csrf` once, then send the value of the
                                `XSRF-TOKEN` cookie in the `X-XSRF-TOKEN` header on every POST, PUT, PATCH
                                and DELETE.

                                **Errors**: `{ "success": false, "error": { "code", "message", "fields" } }`.
                                401 `UNAUTHENTICATED` / `SESSION_EXPIRED`, 403 `FORBIDDEN` / `CSRF_INVALID`,
                                429 `RATE_LIMITED` (see `Retry-After`)."""))
                .components(new Components()
                        .addSecuritySchemes("session", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY).in(SecurityScheme.In.COOKIE).name("CG_SESSION"))
                        .addSecuritySchemes("csrf", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY).in(SecurityScheme.In.HEADER).name("X-XSRF-TOKEN")))
                .addSecurityItem(new SecurityRequirement().addList("session").addList("csrf"));
    }
}
