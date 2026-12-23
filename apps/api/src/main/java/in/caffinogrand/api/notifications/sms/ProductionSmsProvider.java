package in.caffinogrand.api.notifications.sms;

/**
 * Contract for the live SMS provider (to be implemented once a provider is approved).
 *
 * <p>Indian regulations (TRAI DLT) require every commercial SMS to use a registered sender id
 * (header), the Principal Entity ID and a registered content template id, with the text matching
 * the template exactly. An implementation must therefore:
 * <ul>
 *   <li>send {@link SmsMessage#dltTemplateId()} and the configured entity id and sender id;</li>
 *   <li>read credentials only from environment variables (caffino.sms.api-key etc.);</li>
 *   <li>never log the message text (it contains the OTP);</li>
 *   <li>time out quickly and throw {@link SmsDeliveryException} on failure;</li>
 *   <li>return the provider message id for delivery tracking.</li>
 * </ul>
 */
public interface ProductionSmsProvider extends SmsProvider {

    /** Validates configuration (sender id, entity id, template ids, API key) at startup. */
    void verifyConfiguration();
}
