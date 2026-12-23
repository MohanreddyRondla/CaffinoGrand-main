package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentMethod;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.domain.PaymentTransaction;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.repository.PaymentTransactionRepository;
import in.caffinogrand.api.payments.repository.RefundRepository;
import in.caffinogrand.api.payments.web.PaymentDtos.OrderPaymentInfo;
import in.caffinogrand.api.payments.web.PaymentDtos.RefundInfo;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Objects;

/** The online payment part of a customer's order view (state, retry, refunds). No provider ids or card data. */
@Component
public class OrderPaymentViews {

    private final PaymentRepository payments;
    private final PaymentTransactionRepository transactions;
    private final RefundRepository refunds;
    private final PaymentGateway gateway;
    private final PaymentsProperties props;
    private final Clock clock;

    public OrderPaymentViews(PaymentRepository payments, PaymentTransactionRepository transactions, RefundRepository refunds,
                             PaymentGateway gateway, PaymentsProperties props, Clock clock) {
        this.payments = payments;
        this.transactions = transactions;
        this.refunds = refunds;
        this.gateway = gateway;
        this.props = props;
        this.clock = clock;
    }

    public OrderPaymentInfo info(Order o) {
        if (o.getPaymentMethod() != OrderPaymentMethod.ONLINE) return null;
        Payment p = payments.findOnlineForOrder(o.getId()).orElse(null);
        Instant payBy = o.getCreatedAt() == null ? null : o.getCreatedAt().plus(props.pendingOrderWindow());
        boolean windowOpen = payBy != null && payBy.isAfter(clock.instant());
        String method = p == null ? null : transactions.findByPaymentIdOrderByOccurredAtAsc(p.getId()).stream()
                .filter(t -> t.getStatus() != in.caffinogrand.api.payments.domain.PaymentTransactionStatus.FAILED || t.getType()
                        == in.caffinogrand.api.payments.domain.PaymentTransactionType.FAILURE)
                .map(PaymentTransaction::getProviderMethod).filter(Objects::nonNull).reduce((a, b) -> b).orElse(null);
        List<RefundInfo> refundInfo = p == null ? List.of() : refunds.findByPaymentIdOrderByCreatedAtAsc(p.getId()).stream()
                .map(r -> new RefundInfo(r.getAmount().toPlainString(), r.getStatus().name(), r.getCreatedAt(), r.getProcessedAt())).toList();
        PaymentStatus ps = p == null ? PaymentStatus.CREATED : p.getStatus();
        String state;
        boolean canPay = false;
        if (ps == PaymentStatus.REFUNDED) state = "REFUNDED";
        else if (ps == PaymentStatus.PARTIALLY_REFUNDED) state = "PARTIALLY_REFUNDED";
        else if (ps == PaymentStatus.CAPTURED) state = "PAID";
        else if (ps == PaymentStatus.AUTHORIZED) state = "PROCESSING";
        else if (o.getStatus() != OrderStatus.PENDING_PAYMENT) state = "EXPIRED";
        else {
            state = ps == PaymentStatus.FAILED ? "FAILED" : "AWAITING";
            canPay = windowOpen && gateway.isAvailable() && p != null;
        }
        return new OrderPaymentInfo(state, canPay, o.getStatus() == OrderStatus.PENDING_PAYMENT ? payBy : null,
                ps == PaymentStatus.FAILED ? p.getFailureReason() : null, method, "TEST".equals(gateway.mode()), refundInfo);
    }
}
