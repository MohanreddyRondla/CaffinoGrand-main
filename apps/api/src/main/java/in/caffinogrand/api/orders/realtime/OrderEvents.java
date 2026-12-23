package in.caffinogrand.api.orders.realtime;

import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.orders.domain.Order;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

/**
 * Publishes order changes after the transaction commits, so listeners (WebSocket push) never
 * announce a change that was rolled back.
 */
@Component
public class OrderEvents {

    private final ApplicationEventPublisher publisher;

    public OrderEvents(ApplicationEventPublisher publisher) {
        this.publisher = publisher;
    }

    public void changed(Order order, String kind) {
        OrderEvent event = new OrderEvent(kind, order.getId(), order.getOrderNumber(),
                order.getCustomer() == null ? null : order.getCustomer().getId(),
                order.getStatus().name(), order.getPaymentStatus().name());
        AfterCommit.run(() -> publisher.publishEvent(event));
    }
}
