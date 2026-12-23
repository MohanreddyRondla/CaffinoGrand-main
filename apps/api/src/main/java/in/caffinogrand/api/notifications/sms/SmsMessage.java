package in.caffinogrand.api.notifications.sms;

import java.util.Map;

/**
 * An SMS ready to send.
 *
 * @param toE164        recipient, e.g. +919876543210
 * @param template      logical template name
 * @param dltTemplateId template id registered on DLT (null until registration)
 * @param text          final text (contains secrets such as OTPs: never log it outside local development)
 * @param variables     template variables, for providers that render templates themselves
 */
public record SmsMessage(String toE164, SmsTemplate template, String dltTemplateId, String text,
                         Map<String, String> variables) {

    @Override
    public String toString() {
        return "SmsMessage[to=" + toE164 + ", template=" + template + "]"; // never print the text
    }
}
