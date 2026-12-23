package in.caffinogrand.api.payments.repository;

import in.caffinogrand.api.payments.domain.PaymentProvider;
import in.caffinogrand.api.payments.domain.PaymentWebhookEvent;
import in.caffinogrand.api.payments.domain.WebhookEventStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentWebhookEventRepository extends JpaRepository<PaymentWebhookEvent, UUID> {

    Optional<PaymentWebhookEvent> findByProviderAndEventId(PaymentProvider provider, String eventId);

    /** Locks the stored event while it is processed, so two deliveries of one event never run together. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from PaymentWebhookEvent e where e.provider = :provider and e.eventId = :eventId")
    Optional<PaymentWebhookEvent> findForUpdate(@Param("provider") PaymentProvider provider, @Param("eventId") String eventId);

    List<PaymentWebhookEvent> findByStatusOrderByReceivedAtAsc(WebhookEventStatus status);

    List<PaymentWebhookEvent> findByPaymentIdOrderByReceivedAtAsc(UUID paymentId);

    @Query("select e from PaymentWebhookEvent e order by e.receivedAt desc")
    List<PaymentWebhookEvent> findRecent(Pageable page);

    @Query("select count(e) from PaymentWebhookEvent e where e.status = :status and e.receivedAt >= :from and e.receivedAt < :to")
    long countByStatusBetween(@Param("status") WebhookEventStatus status, @Param("from") Instant from, @Param("to") Instant to);

    @Query("select count(e) from PaymentWebhookEvent e where e.signatureValid = false and e.receivedAt >= :from and e.receivedAt < :to")
    long countInvalidBetween(@Param("from") Instant from, @Param("to") Instant to);

    /**
     * Stores an event only if it has not been seen before. Returns 1 for a new event and 0 for a
     * duplicate delivery, without raising an error or aborting the transaction.
     */
    @Modifying
    @Query(value = """
            insert into payment_webhook_events
                (provider, event_id, event_type, signature_valid, payload, payload_sha256, status, last_error, received_at)
            values (:provider, :eventId, :eventType, :signatureValid, cast(:payload as jsonb), :sha256, :status, :lastError, :receivedAt)
            on conflict (provider, event_id) do nothing
            """, nativeQuery = true)
    int insertIfAbsent(@Param("provider") String provider, @Param("eventId") String eventId,
                       @Param("eventType") String eventType, @Param("signatureValid") boolean signatureValid,
                       @Param("payload") String payload, @Param("sha256") String sha256,
                       @Param("status") String status, @Param("lastError") String lastError,
                       @Param("receivedAt") Instant receivedAt);
}
