package in.caffinogrand.api.notifications.sms;

import in.caffinogrand.api.common.exception.ApiException;
import org.springframework.http.HttpStatus;

/** The SMS could not be sent. Returned to the client as 503 SMS_UNAVAILABLE. */
public class SmsDeliveryException extends ApiException {

    public SmsDeliveryException(String detail) {
        super(HttpStatus.SERVICE_UNAVAILABLE, "SMS_UNAVAILABLE",
                "We could not send the OTP right now. Please try again in a few minutes.");
        initCause(new IllegalStateException(detail));
    }
}
