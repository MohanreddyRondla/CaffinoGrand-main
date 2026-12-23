package in.caffinogrand.api.notifications.customer;

import in.caffinogrand.api.audit.service.AuditRecorded;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Creates the customer's notification from an audited event, after the audit entry has committed (and so
 * after the order, booking, enquiry or payment change it describes). Nothing here can affect that change:
 * it has already committed, and any failure is logged and dropped.
 */
@Component
public class CustomerNotificationListener {

    private static final Logger log = LoggerFactory.getLogger(CustomerNotificationListener.class);

    private final CustomerNotificationService notifications;

    public CustomerNotificationListener(CustomerNotificationService notifications) {
        this.notifications = notifications;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onAuditRecorded(AuditRecorded recorded) {
        try {
            notifications.notifyCustomer(recorded);
        } catch (RuntimeException e) {
            log.error("could not create a customer notification for {}", recorded.event().action(), e);
        }
    }
}