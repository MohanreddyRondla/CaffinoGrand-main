package in.caffinogrand.api.partyhall.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Releases expired party hall date holds every minute (configurable). Holding and confirming also
 * release expired holds themselves, so a late run never lets two bookings overlap.
 */
@Component
@ConditionalOnProperty(name = "caffino.party-hall.hold-sweep-enabled", havingValue = "true", matchIfMissing = true)
public class HoldExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(HoldExpiryJob.class);

    private final HallStaffService service;

    public HoldExpiryJob(HallStaffService service) {
        this.service = service;
    }

    @Scheduled(initialDelayString = "${caffino.party-hall.hold-sweep:PT1M}", fixedDelayString = "${caffino.party-hall.hold-sweep:PT1M}")
    public void run() {
        try {
            int released = service.releaseExpiredHolds();
            if (released > 0) log.info("released {} expired party hall date hold(s)", released);
        } catch (RuntimeException e) {
            log.warn("party hall hold sweep failed: {}", e.getMessage());
        }
    }
}
