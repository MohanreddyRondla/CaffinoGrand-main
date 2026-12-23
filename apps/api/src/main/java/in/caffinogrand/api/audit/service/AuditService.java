package in.caffinogrand.api.audit.service;

import in.caffinogrand.api.audit.domain.AuditLog;
import in.caffinogrand.api.audit.repository.AuditLogRepository;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.security.RequestContext;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Writes audit events. Each event is committed in its own transaction, so failed logins and
 * lockouts are recorded even when the surrounding request fails.
 *
 * <p>Never pass passwords, OTPs, session ids, CSRF tokens or other secrets in {@code details};
 * keys that look like secrets are rejected as a safety net.
 *
 * <p>After an entry is saved an {@link AuditRecorded} event is published, so other modules can react to
 * what happened (Phase 10: staff notifications) without the business services knowing about them.
 */
@Service
public class AuditService {

    private static final Logger log = LoggerFactory.getLogger(AuditService.class);
    private static final Set<String> FORBIDDEN_KEYS = Set.of("password", "otp", "code", "token", "session", "secret", "hash");

    private final AuditLogRepository repository;
    private final EntityManager em;
    private final ObjectMapper mapper;
    private final ApplicationEventPublisher publisher;

    public AuditService(AuditLogRepository repository, EntityManager em, ObjectMapper mapper, ApplicationEventPublisher publisher) {
        this.repository = repository;
        this.em = em;
        this.mapper = mapper;
        this.publisher = publisher;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(AuditEvent event) {
        AuditLog entry = new AuditLog();
        entry.setActorType(event.actorType());
        if (event.actorUserId() != null) {
            entry.setActor(em.getReference(User.class, event.actorUserId()));
        }
        entry.setAction(event.action());
        entry.setEntityType(event.entityType());
        entry.setEntityId(event.entityId());
        entry.setBeforeState(json(event.before()));
        entry.setAfterState(json(event.after()));
        entry.setIpAddress(RequestContext.clientIp());
        entry.setUserAgent(RequestContext.userAgent());
        entry.setRequestId(RequestContext.requestId());
        repository.save(entry);
        // Listeners (staff notifications) run only after this audit entry has committed; see AuditRecorded.
        publisher.publishEvent(new AuditRecorded(entry.getId(), event));
        log.info("audit action={} entity={}:{} actor={}", event.action(), event.entityType(), event.entityId(), event.actorUserId());
    }

    private String json(Map<String, ?> details) {
        if (details == null || details.isEmpty()) {
            return null;
        }
        details.keySet().forEach(key -> {
            String k = key.toLowerCase();
            if (FORBIDDEN_KEYS.stream().anyMatch(k::contains)) {
                throw new IllegalArgumentException("Audit details must not contain secrets: " + key);
            }
        });
        return mapper.writeValueAsString(details);
    }

    /**
     * @param before state before the change (may be null)
     * @param after  state after the change, or event details
     */
    public record AuditEvent(String action, ActorType actorType, UUID actorUserId, String entityType, UUID entityId,
                             Map<String, ?> before, Map<String, ?> after) {

        public static AuditEvent of(String action, ActorType actorType, UUID actorUserId, String entityType,
                                    UUID entityId, Map<String, ?> details) {
            return new AuditEvent(action, actorType, actorUserId, entityType, entityId, null, details);
        }
    }
}
