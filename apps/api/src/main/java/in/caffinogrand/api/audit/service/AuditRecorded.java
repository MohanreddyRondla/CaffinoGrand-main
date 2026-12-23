package in.caffinogrand.api.audit.service;

import java.util.UUID;

/**
 * Published by {@link AuditService} when an audit entry has been saved. Listeners that use
 * {@code @TransactionalEventListener} (the default AFTER_COMMIT phase) see it only once the entry is
 * durable, which is also after the business change it describes has committed: business services
 * record their audit events after their own transaction commits.
 *
 * @param auditLogId the saved audit_logs row
 * @param event      what happened (action, actor, entity, details)
 */
public record AuditRecorded(UUID auditLogId, AuditService.AuditEvent event) {
}
