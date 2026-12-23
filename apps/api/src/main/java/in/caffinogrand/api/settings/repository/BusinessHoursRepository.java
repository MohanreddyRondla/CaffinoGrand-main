package in.caffinogrand.api.settings.repository;

import in.caffinogrand.api.settings.domain.BusinessHours;
import in.caffinogrand.api.settings.domain.BusinessService;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BusinessHoursRepository extends JpaRepository<BusinessHours, UUID> {

    List<BusinessHours> findByServiceOrderByDayOfWeekAscOpensAtAsc(BusinessService service);
}
