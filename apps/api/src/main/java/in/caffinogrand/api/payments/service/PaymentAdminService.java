package in.caffinogrand.api.payments.service;

import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.orders.service.OrderViews;
import in.caffinogrand.api.payments.domain.Payment;
import in.caffinogrand.api.payments.domain.PaymentMethod;
import in.caffinogrand.api.payments.domain.PaymentPurpose;
import in.caffinogrand.api.payments.domain.PaymentReconciliationReport;
import in.caffinogrand.api.payments.domain.PaymentStatus;
import in.caffinogrand.api.payments.domain.PaymentTransaction;
import in.caffinogrand.api.payments.domain.PaymentWebhookEvent;
import in.caffinogrand.api.payments.domain.Refund;
import in.caffinogrand.api.payments.domain.RefundStatus;
import in.caffinogrand.api.payments.repository.PaymentReconciliationReportRepository;
import in.caffinogrand.api.payments.repository.PaymentRepository;
import in.caffinogrand.api.payments.repository.PaymentTransactionRepository;
import in.caffinogrand.api.payments.repository.PaymentWebhookEventRepository;
import in.caffinogrand.api.payments.repository.RefundRepository;
import in.caffinogrand.api.payments.web.PaymentDtos.Issue;
import in.caffinogrand.api.payments.web.PaymentDtos.Overview;
import in.caffinogrand.api.payments.web.PaymentDtos.PaymentDetail;
import in.caffinogrand.api.payments.web.PaymentDtos.PaymentPage;
import in.caffinogrand.api.payments.web.PaymentDtos.PaymentRow;
import in.caffinogrand.api.payments.web.PaymentDtos.RefundLine;
import in.caffinogrand.api.payments.web.PaymentDtos.ReportView;
import in.caffinogrand.api.payments.web.PaymentDtos.TransactionLine;
import in.caffinogrand.api.payments.web.PaymentDtos.WebhookLine;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Owner / manager payments screen: list, detail with the full trail, refunds and reconciliation reports. */
@Service
public class PaymentAdminService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final PaymentRepository payments;
    private final PaymentTransactionRepository transactions;
    private final RefundRepository refunds;
    private final PaymentWebhookEventRepository webhooks;
    private final PaymentReconciliationReportRepository reports;
    private final OrderViews views;
    private final PaymentGateway gateway;
    private final ObjectMapper mapper;
    private final Clock clock;

    public PaymentAdminService(PaymentRepository payments, PaymentTransactionRepository transactions, RefundRepository refunds,
                               PaymentWebhookEventRepository webhooks, PaymentReconciliationReportRepository reports,
                               OrderViews views, PaymentGateway gateway, ObjectMapper mapper, Clock clock) {
        this.payments = payments;
        this.transactions = transactions;
        this.refunds = refunds;
        this.webhooks = webhooks;
        this.reports = reports;
        this.views = views;
        this.gateway = gateway;
        this.mapper = mapper;
        this.clock = clock;
    }

    /**
     * @param purpose ORDER or PARTY_HALL (both hall kinds); null = all
     * @param status  a payment status; null = all
     * @param method  ONLINE (Razorpay) or COUNTER (cash / UPI at the counter); null = all
     * @param from    first day (India time), default 30 days ago
     * @param to      last day inclusive, default today
     */
    @Transactional(readOnly = true)
    public PaymentPage list(String purpose, String status, String method, LocalDate from, LocalDate to, int page) {
        Set<PaymentPurpose> purposes = purpose == null || purpose.isBlank() ? EnumSet.allOf(PaymentPurpose.class)
                : switch (purpose) {
                    case "ORDER" -> EnumSet.of(PaymentPurpose.ORDER);
                    case "PARTY_HALL" -> EnumSet.of(PaymentPurpose.PARTY_HALL_ADVANCE, PaymentPurpose.PARTY_HALL_BALANCE);
                    default -> throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "INVALID_FILTER", "Unknown purpose.");
                };
        Set<PaymentStatus> statuses;
        try {
            statuses = status == null || status.isBlank() ? EnumSet.allOf(PaymentStatus.class) : EnumSet.of(PaymentStatus.valueOf(status));
        } catch (IllegalArgumentException e) {
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "INVALID_FILTER", "Unknown status.");
        }
        Set<PaymentMethod> methods = method == null || method.isBlank() ? EnumSet.allOf(PaymentMethod.class)
                : "ONLINE".equals(method) ? EnumSet.of(PaymentMethod.RAZORPAY) : EnumSet.of(PaymentMethod.CASH, PaymentMethod.UPI_AT_COUNTER);
        LocalDate today = LocalDate.now(clock.withZone(IST));
        LocalDate last = to == null ? today : to;
        LocalDate first = from == null ? last.minusDays(30) : from;
        if (first.isAfter(last)) throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "INVALID_FILTER", "The start date is after the end date.");
        Instant start = first.atStartOfDay(IST).toInstant();
        Instant end = last.plusDays(1).atStartOfDay(IST).toInstant();
        Page<Payment> result = payments.search(purposes, statuses, methods, start, end, PageRequest.of(Math.max(page, 0), 25));
        return new PaymentPage(result.getContent().stream().map(this::row).toList(), result.getNumber(), result.getTotalPages(),
                result.getTotalElements());
    }

    @Transactional(readOnly = true)
    public PaymentDetail detail(AuthPrincipal staff, UUID id) {
        Payment p = payments.findById(id).orElseThrow(() -> ApiException.notFound("Payment"));
        List<TransactionLine> txs = transactions.findByPaymentIdOrderByOccurredAtAsc(id).stream().map(PaymentAdminService::line).toList();
        List<Refund> rs = refunds.findByPaymentIdOrderByCreatedAtAsc(id);
        List<RefundLine> refundLines = rs.stream().map(r -> new RefundLine(r.getId(), money(r.getAmount()), r.getStatus().name(),
                r.getSource().name(), r.getReason(), r.getRazorpayRefundId(), views.staffName(r.getInitiatedBy()), r.getSubmitAttempts(),
                r.getFailureReason(), r.getCreatedAt(), r.getProcessedAt(), providerError(r))).toList();
        List<WebhookLine> hooks = webhooks.findByPaymentIdOrderByReceivedAtAsc(id).stream().map(PaymentAdminService::hook).toList();
        BigDecimal refundable = refundable(p);
        List<String> actions = new ArrayList<>();
        if (p.getMethod() == PaymentMethod.RAZORPAY && gateway.isAvailable()) actions.add("RECHECK");
        if (staff.hasPermission("payments.refund") && p.getMethod() == PaymentMethod.RAZORPAY && gateway.isAvailable()
                && refundable.signum() > 0) {
            actions.add("REFUND");
        }
        String customer = p.getOrder() != null ? p.getOrder().getCustomerName()
                : p.getPartyHallBooking() != null ? p.getPartyHallBooking().getContactName() : null;
        return new PaymentDetail(row(p), customer, p.getFailureReason(), money(refundable), views.staffName(p.getCollectedBy()),
                txs, refundLines, hooks, actions, gateway.mode());
    }

    @Transactional(readOnly = true)
    public List<WebhookLine> recentWebhooks() {
        return webhooks.findRecent(PageRequest.of(0, 50)).stream().map(PaymentAdminService::hook).toList();
    }

    @Transactional(readOnly = true)
    public Overview overview() {
        List<ReportView> history = reports.findTop14ByOrderByCreatedAtDesc().stream().map(this::report).toList();
        return new Overview(gateway.isAvailable(), gateway.mode(), history.isEmpty() ? null : history.get(0), history);
    }

    @Transactional(readOnly = true)
    public ReportView report(UUID id) {
        return reports.findById(id).map(this::report).orElseThrow(() -> ApiException.notFound("Report"));
    }

    // ------------------------------------------------------------------ mapping

    BigDecimal refundable(Payment p) {
        if (p.getStatus() != PaymentStatus.CAPTURED && p.getStatus() != PaymentStatus.PARTIALLY_REFUNDED) return BigDecimal.ZERO.setScale(2);
        return p.getAmount().subtract(refunds.sumActive(p.getId())).max(BigDecimal.ZERO).setScale(2);
    }

    PaymentRow row(Payment p) {
        String providerMethod = transactions.findByPaymentIdOrderByOccurredAtAsc(p.getId()).stream()
                .map(PaymentTransaction::getProviderMethod).filter(m -> m != null).reduce((a, b) -> b).orElse(null);
        boolean attention = p.getStatus() == PaymentStatus.AUTHORIZED
                || refunds.findByPaymentId(p.getId()).stream().anyMatch(r -> r.getStatus() != RefundStatus.PROCESSED)
                || (p.getOrder() != null && PaymentStatus.CAPTURED_STATES.contains(p.getStatus()) && p.getStatus() != PaymentStatus.REFUNDED
                    && (p.getOrder().getStatus() == in.caffinogrand.api.orders.domain.OrderStatus.CANCELLED
                        || p.getOrder().getStatus() == in.caffinogrand.api.orders.domain.OrderStatus.REJECTED));
        return new PaymentRow(p.getId(), p.getPurpose().name(), PaymentReconciliationService.reference(p),
                p.getOrder() == null ? null : p.getOrder().getOrderNumber(),
                p.getPartyHallBooking() == null ? null : p.getPartyHallBooking().getEnquiryNumber(),
                p.getMethod().name(), p.getStatus().name(), money(p.getAmount()), money(p.getAmountRefunded()), p.getRazorpayOrderId(),
                providerMethod, p.getCreatedAt(), p.getCapturedAt(), attention);
    }

    private static TransactionLine line(PaymentTransaction t) {
        String error = t.getErrorDescription() != null ? t.getErrorDescription() : t.getErrorCode();
        return new TransactionLine(t.getType().name(), t.getStatus().name(), money(t.getAmount()), t.getRazorpayPaymentId(),
                t.getProviderMethod(), error, t.getSource().name(), t.isSignatureVerified(), t.getOccurredAt());
    }

    private static WebhookLine hook(PaymentWebhookEvent e) {
        return new WebhookLine(e.getId(), e.getEventType(), e.getStatus().name(), e.isSignatureValid(), e.getProcessingAttempts(),
                e.getLastError(), e.getReceivedAt(), e.getProcessedAt());
    }

    private ReportView report(PaymentReconciliationReport r) {
        List<Map<String, Object>> raw = mapper.readValue(r.getIssues(), new TypeReference<List<Map<String, Object>>>() {
        });
        List<Issue> issues = raw.stream().map(m -> new Issue((String) m.get("type"), (String) m.get("message"),
                m.get("paymentId") == null ? null : UUID.fromString((String) m.get("paymentId")), (String) m.get("reference"))).toList();
        return new ReportView(r.getId(), r.getTriggerType().name(), views.staffName(r.getRunBy()), r.getPeriodStart(), r.getPeriodEnd(),
                r.getCapturedCount(), money(r.getCapturedAmount()), r.getRefundedCount(), money(r.getRefundedAmount()), r.getFailedCount(),
                r.getCheckedCount(), r.getCorrectedCount(), r.isProviderReachable(), issues, r.getCreatedAt());
    }

    private Map<String, Object> providerError(Refund r) {
        if (r.getProviderError() == null) return null;
        return mapper.readValue(r.getProviderError(), new TypeReference<Map<String, Object>>() {
        });
    }

    static String money(BigDecimal v) {
        return v == null ? null : v.setScale(2).toPlainString();
    }
}
