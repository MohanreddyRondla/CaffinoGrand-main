package in.caffinogrand.api.payments.service;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Online payment timing under {@code caffino.payments}.
 *
 * @param pendingOrderWindow  how long an unpaid online food order waits for payment before it is cancelled
 *                            (PAYMENT_PENDING_ORDER_WINDOW, approved default 15 minutes)
 * @param reconcileStaleAfter an unfinished payment not updated for this long is re-checked with the provider
 * @param reconcileLookback   how far back unfinished payments are re-checked
 * @param authorizedAlertAfter an authorised-but-not-captured payment older than this is reported (auto-capture check)
 */
@ConfigurationProperties(prefix = "caffino.payments")
public record PaymentsProperties(Duration pendingOrderWindow, Duration reconcileStaleAfter, Duration reconcileLookback,
                                 Duration authorizedAlertAfter) {

    public PaymentsProperties {
        if (pendingOrderWindow == null) pendingOrderWindow = Duration.ofMinutes(15);
        if (reconcileStaleAfter == null) reconcileStaleAfter = Duration.ofMinutes(5);
        if (reconcileLookback == null) reconcileLookback = Duration.ofDays(3);
        if (authorizedAlertAfter == null) authorizedAlertAfter = Duration.ofMinutes(30);
        if (pendingOrderWindow.isNegative() || pendingOrderWindow.isZero()) {
            throw new IllegalArgumentException("caffino.payments.pending-order-window must be positive");
        }
    }
}
