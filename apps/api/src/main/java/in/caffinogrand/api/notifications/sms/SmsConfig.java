package in.caffinogrand.api.notifications.sms;

import in.caffinogrand.api.common.config.SmsProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

/** Selects the SMS provider from {@code caffino.sms.provider}. */
@Configuration(proxyBeanMethods = false)
public class SmsConfig {

    @Bean
    SmsProvider smsProvider(SmsProperties props, Environment env) {
        return switch (props.provider()) {
            case DEVELOPMENT -> {
                if (env.acceptsProfiles(Profiles.of("prod"))) {
                    throw new IllegalStateException(
                            "caffino.sms.provider=DEVELOPMENT is not allowed with the prod profile. "
                                    + "Configure an approved SMS provider or use DISABLED.");
                }
                yield new DevelopmentSmsProvider();
            }
            case DISABLED -> new DisabledSmsProvider();
        };
    }
}
