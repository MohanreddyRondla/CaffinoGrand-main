package in.caffinogrand.api.common.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

/**
 * Online ordering settings under {@code caffino.ordering}. Business values (tax, prep time, slots,
 * charges) are not here: they live in the restaurant settings row and are owned by the restaurant.
 *
 * @param handoverSecret       server secret for deriving pickup handover codes (HMAC-SHA256). Required, ≥ 32 chars.
 * @param handoverMaxAttempts  wrong code attempts allowed per order within {@code handoverAttemptWindow}
 * @param handoverAttemptWindow window for the attempt limit
 * @param cartTtl              how long a logged-in customer's saved cart is kept
 */
@Validated
@ConfigurationProperties(prefix = "caffino.ordering")
public record OrderingProperties(
        @NotBlank @Size(min = 32, message = "HANDOVER_CODE_SECRET must be at least 32 characters") String handoverSecret,
        @Min(1) @Max(20) int handoverMaxAttempts,
        Duration handoverAttemptWindow,
        Duration cartTtl) {

    public OrderingProperties {
        if (handoverMaxAttempts == 0) handoverMaxAttempts = 5;
        if (handoverAttemptWindow == null) handoverAttemptWindow = Duration.ofMinutes(15);
        if (cartTtl == null) cartTtl = Duration.ofDays(7);
    }
}
