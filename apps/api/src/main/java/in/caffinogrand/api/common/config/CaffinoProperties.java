package in.caffinogrand.api.common.config;

import jakarta.validation.constraints.NotEmpty;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.util.List;

/**
 * Application settings under the {@code caffino.*} prefix. Values come from environment variables,
 * see .env.example at the repository root.
 */
@Validated
@ConfigurationProperties(prefix = "caffino")
public record CaffinoProperties(Cors cors) {

    public record Cors(@NotEmpty List<String> allowedOrigins) {
    }
}
