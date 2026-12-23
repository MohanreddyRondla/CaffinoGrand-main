package in.caffinogrand.api.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * SMS delivery settings ({@code caffino.sms.*}). No provider has been selected yet, so there is no
 * live provider implementation and no credentials are configured.
 *
 * @param provider    DEVELOPMENT (local only: writes the message to the application log) or
 *                    DISABLED (default: OTP requests fail with SMS_UNAVAILABLE).
 * @param senderId    DLT-approved sender id (header), from the chosen provider.
 * @param dltEntityId Principal Entity ID registered on the DLT platform.
 * @param apiBaseUrl  provider API base URL (set when a provider is chosen).
 * @param apiKey      provider API key: environment variable only, never committed.
 * @param loginOtp    DLT template for the login OTP.
 */
@ConfigurationProperties(prefix = "caffino.sms")
public record SmsProperties(
        @DefaultValue("DISABLED") Provider provider,
        String senderId,
        String dltEntityId,
        String apiBaseUrl,
        String apiKey,
        @DefaultValue Template loginOtp) {

    public enum Provider { DEVELOPMENT, DISABLED }

    /**
     * @param dltTemplateId the template id registered on DLT (unknown until registration)
     * @param text          must match the registered template exactly; {#otp#} and {#minutes#} are replaced
     */
    public record Template(
            String dltTemplateId,
            @DefaultValue("{#otp#} is your Caffino Grand login OTP. It is valid for {#minutes#} minutes. Do not share it with anyone.")
            String text) {
    }
}
