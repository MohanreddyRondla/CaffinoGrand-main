package in.caffinogrand.api.payments.repository;

import in.caffinogrand.api.payments.domain.PaymentReconciliationReport;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentReconciliationReportRepository extends JpaRepository<PaymentReconciliationReport, UUID> {

    Optional<PaymentReconciliationReport> findFirstByOrderByCreatedAtDesc();

    List<PaymentReconciliationReport> findTop14ByOrderByCreatedAtDesc();
}
