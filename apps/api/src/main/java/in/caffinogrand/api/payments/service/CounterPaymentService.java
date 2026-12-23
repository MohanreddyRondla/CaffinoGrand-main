package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.common.domain.Money;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.orders.domain.Order;
import in.caffinogrand.api.orders.domain.OrderPaymentMethod;
import in.caffinogrand.api.orders.domain.OrderPaymentStatus;
import in.caffinogrand.api.orders.domain.OrderStatus;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentEventSource;
import in.caffinogrand.api.payments.domain.PaymentMethod;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.domain.PaymentTransaction;
import in.caffinogrand.api.payments.domain.PaymentTransactionStatus;
import in.caffinogrand.api.payments.domain.PaymentTransactionType;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.users.domain.User;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/**
 * Cash (or UPI at the counter) collected by staff at pickup. The caller must hold the order row
 * lock. Duplicate collection is refused here and, as a last line of defence, by the database
 * (one successful payment per order; PAID needs a captured payment).
 */
@Service
public class CounterPaymentService {

    private final PaymentRepository payments;
    private final Clock clock;

    public CounterPaymentService(PaymentRepository payments, Clock clock) {
        this.payments = payments;
        this.clock = clock;
    }

    public Payment collect(Order order, BigDecimal amount, PaymentMethod method, User collectedBy) {
        if (method != PaymentMethod.CASH && method != PaymentMethod.UPI_AT_COUNTER) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PAYMENT_METHOD", "Choose cash or UPI at the counter.");
        }
        if (order.getPaymentMethod() != OrderPaymentMethod.PAY_AT_PICKUP) {
            throw ApiException.conflict("NOT_PAY_AT_PICKUP", "This order is not paid at pickup.");
        }
        if (order.getPaymentStatus() == OrderPaymentStatus.PAID) {
            throw ApiException.conflict("ALREADY_PAID", "Payment for this order has already been recorded.");
        }
        if (order.getStatus() == OrderStatus.CANCELLED || order.getStatus() == OrderStatus.REJECTED) {
            throw ApiException.conflict("ORDER_CLOSED", "This order was cancelled; no payment can be collected.");
        }
        if (Money.round(amount).compareTo(order.getTotalAmount()) != 0) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "AMOUNT_MISMATCH",
                    "The amount must equal the order total of ₹" + order.getTotalAmount().toPlainString() + ".");
        }
        Instant now = clock.instant();
        Payment p = Payment.forOrder(order, method, order.getTotalAmount(), "counter:" + UUID.randomUUID());
        p.setStatus(PaymentStatus.CAPTURED);
        p.setCollectedBy(collectedBy);
        p.setCollectedAt(now);
        p.setCapturedAt(now);
        PaymentTransaction t = new PaymentTransaction();
        t.setType(PaymentTransactionType.CASH_COLLECTION);
        t.setStatus(PaymentTransactionStatus.SUCCESS);
        t.setAmount(order.getTotalAmount());
        t.setCurrency(order.getCurrency());
        t.setProviderMethod(method == PaymentMethod.CASH ? "cash" : "upi_at_counter");
        t.setSource(PaymentEventSource.STAFF);
        t.setOccurredAt(now);
        p.record(t);
        payments.saveAndFlush(p);
        order.setPaymentStatus(OrderPaymentStatus.PAID);
        return p;
    }
}
