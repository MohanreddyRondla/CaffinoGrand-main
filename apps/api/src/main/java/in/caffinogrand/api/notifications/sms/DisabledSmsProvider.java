package in.caffinogrand.api.notifications.sms;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Default until an SMS provider is approved: every send fails with 503 SMS_UNAVAILABLE. */
public class DisabledSmsProvider implements SmsProvider {

    private static final Logger log = LoggerFactory.getLogger(DisabledSmsProvider.class);

    public DisabledSmsProvider() {
        log.warn("SMS delivery is DISABLED (caffino.sms.provider=DISABLED). Customer OTP login will not work.");
    }

    @Override
    public void send(SmsMessage message) {
        throw new SmsDeliveryException("SMS provider not configured");
    }

    @Override
    public String name() {
        return "disabled";
    }
}
