package in.caffinogrand.api.notifications.sms;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * LOCAL DEVELOPMENT ONLY. Instead of sending an SMS, writes the message to the API log so a
 * developer can read the OTP in their own terminal. It is never returned by any API, and
 * {@link SmsConfig} refuses to start the application with this provider under the "prod" profile.
 */
public class DevelopmentSmsProvider implements SmsProvider {

    private static final Logger log = LoggerFactory.getLogger("DEV-SMS");

    public DevelopmentSmsProvider() {
        log.warn("DevelopmentSmsProvider is active: SMS messages are written to this log and NOT sent.");
    }

    @Override
    public void send(SmsMessage message) {
        log.info(">>> [DEV SMS] to {}: {}", message.toE164(), message.text());
    }

    @Override
    public String name() {
        return "development";
    }
}
