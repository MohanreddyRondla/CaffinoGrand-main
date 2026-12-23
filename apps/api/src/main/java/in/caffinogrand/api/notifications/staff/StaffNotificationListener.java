package in.caffinogrand.api.notifications.staff;

import in.caffinogrand.api.audit.service.AuditRecorded;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Creates staff notifications from audited events, after the audit entry has committed (and so after
 * the business change it describes). Nothing here can affect the business operation: it has already
 * committed, and any failure is logged and dropped.
 */
@Component
public class StaffNotificationListener {

    private static final Logger log = LoggerFactory.getLogger(StaffNotificationListener.class);

    private final StaffNotificationService notifications;

    public StaffNotificationListener(StaffNotificationService notifications) {
        this.notifications = notifications;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onAuditRecorded(AuditRecorded recorded) {
        try {
            notifications.notifyStaff(recorded);
        } catch (RuntimeException e) {
            log.error("could not create staff notifications for {}", recorded.event().action(), e);
        }
    }
}
