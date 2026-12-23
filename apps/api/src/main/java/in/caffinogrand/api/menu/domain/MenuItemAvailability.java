package in.caffinogrand.api.menu.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.LocalTime;

/**
 * Optional time window when an item can be ordered (e.g. breakfast only). An item with no windows
 * is orderable whenever ordering is open. dayOfWeek null = every day (ISO-8601, 1 = Monday).
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "menu_item_availability")
public class MenuItemAvailability extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "menu_item_id", nullable = false, updatable = false)
    private MenuItem menuItem;

    @Column(name = "day_of_week")
    private Integer dayOfWeek;

    @Column(name = "start_time", nullable = false)
    @JdbcTypeCode(SqlTypes.LOCAL_TIME)
    private LocalTime startTime;

    @Column(name = "end_time", nullable = false)
    @JdbcTypeCode(SqlTypes.LOCAL_TIME)
    private LocalTime endTime;

    @Column(name = "valid_from")
    private LocalDate validFrom;

    @Column(name = "valid_until")
    private LocalDate validUntil;

    public MenuItemAvailability(MenuItem menuItem, LocalTime startTime, LocalTime endTime) {
        this.menuItem = menuItem;
        this.startTime = startTime;
        this.endTime = endTime;
    }
}
