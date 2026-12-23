package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.payments.domain.PaymentReconciliationReport;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Scheduled payment work (switch off with caffino.payments.jobs-enabled=false, e.g. in tests):
 * <ul>
 *   <li>every minute: cancel unpaid online orders whose payment window ended;</li>
 *   <li>every 10 minutes: re-check unfinished payments and refunds with Razorpay;</li>
 *   <li>daily (06:00 India time by default): reconciliation summary for owners and managers.</li>
 * </ul>
 * Each step locks the rows it changes, so overlapping runs (or several API servers) are safe.
 */
@Component
@ConditionalOnProperty(name = "caffino.payments.jobs-enabled", havingValue = "true", matchIfMissing = true)
public class PaymentJobs {

    private static final Logger log = LoggerFactory.getLogger(PaymentJobs.class);

    private final PaymentReconciliationService reconciliation;

    public PaymentJobs(PaymentReconciliationService reconciliation) {
        this.reconciliation = reconciliation;
    }

    @Scheduled(initialDelayString = "${caffino.payments.expiry-sweep:PT1M}", fixedDelayString = "${caffino.payments.expiry-sweep:PT1M}")
    public void expireUnpaidOrders() {
        try {
            int n = reconciliation.expirePendingOrders();
            if (n > 0) log.info("cancelled {} unpaid online order(s)", n);
        } catch (RuntimeException e) {
            log.warn("unpaid order sweep failed: {}", e.getClass().getSimpleName());
        }
    }

    @Scheduled(initialDelayString = "${caffino.payments.reconcile-sweep:PT10M}", fixedDelayString = "${caffino.payments.reconcile-sweep:PT10M}")
    public void sweep() {
        try {
            var r = reconciliation.sweep();
            if (r.corrected() > 0) log.info("payment reconciliation corrected {} record(s)", r.corrected());
        } catch (RuntimeException e) {
            log.warn("payment reconciliation sweep failed: {}", e.getClass().getSimpleName());
        }
    }

    @Scheduled(cron = "${caffino.payments.daily-summary-cron:0 0 6 * * *}", zone = "${caffino.payments.daily-summary-zone:Asia/Kolkata}")
    public void dailySummary() {
        try {
            var report = reconciliation.runReport(PaymentReconciliationReport.Trigger.SCHEDULED, null);
            log.info("daily payment reconciliation: {} issue(s)", report.getIssueCount());
        } catch (RuntimeException e) {
            log.warn("daily payment reconciliation failed: {}", e.getClass().getSimpleName());
        }
    }
}
