package in.caffinogrand.api.settings.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.LocalTime;

/**
 * One opening window. A day can have several windows (e.g. lunch and dinner).
 * dayOfWeek uses ISO-8601 (1 = Monday ... 7 = Sunday). No rows are seeded because hours are unknown.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "business_hours")
public class BusinessHours extends BaseEntity {

    @Enumerated(EnumType.STRING)
    @Column(name = "service", nullable = false, length = 20)
    private BusinessService service;

    @Column(name = "day_of_week", nullable = false)
    private int dayOfWeek;

    @Column(name = "opens_at", nullable = false)
    @JdbcTypeCode(SqlTypes.LOCAL_TIME)
    private LocalTime opensAt;

    @Column(name = "closes_at", nullable = false)
    @JdbcTypeCode(SqlTypes.LOCAL_TIME)
    private LocalTime closesAt;

    /** True when the window ends after midnight (closesAt is on the next day). */
    @Column(name = "closes_next_day", nullable = false)
    private boolean closesNextDay;
}
