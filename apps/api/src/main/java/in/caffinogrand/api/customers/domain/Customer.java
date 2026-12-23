package in.caffinogrand.api.customers.domain;

import in.caffinogrand.api.common.persistence.BaseEntity;
import in.caffinogrand.api.users.domain.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/** Customer profile. The mobile number lives on {@link User}; the vehicle is remembered for drive-in pickup. */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "customers")
public class Customer extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true, updatable = false)
    private User user;

    @Column(name = "full_name", length = 120)
    private String fullName;

    @Column(name = "email", columnDefinition = "citext")
    private String email;

    @Column(name = "vehicle_number", length = 20)
    private String vehicleNumber;

    @Column(name = "vehicle_description", length = 100)
    private String vehicleDescription;

    @Column(name = "terms_accepted_at")
    private Instant termsAcceptedAt;

    @OneToMany(mappedBy = "customer", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<CustomerAddress> addresses = new ArrayList<>();

    @OneToMany(mappedBy = "customer", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<CustomerNotificationPreference> notificationPreferences = new ArrayList<>();

    public Customer(User user) {
        this.user = user;
    }
}
