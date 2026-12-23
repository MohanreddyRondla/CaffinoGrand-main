package in.caffinogrand.api.notifications.sms;

/**
 * Sends transactional SMS. Implementations:
 * <ul>
 *   <li>{@link DevelopmentSmsProvider}: local development only, writes to the application log.</li>
 *   <li>{@link DisabledSmsProvider}: the default until a provider is approved; always fails.</li>
 *   <li>a {@link ProductionSmsProvider} for the chosen Indian DLT provider (not implemented yet).</li>
 * </ul>
 */
public interface SmsProvider {

    /**
     * @throws SmsDeliveryException if the message could not be handed to the provider
     */
    void send(SmsMessage message);

    /** Short name for logs and health information. */
    String name();
}
