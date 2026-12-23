package in.caffinogrand.api.customers.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.audit.service.AuditService.AuditEvent;
import in.caffinogrand.api.auth.web.AuthDtos.CustomerProfile;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.customers.domain.Customer;
import in.caffinogrand.api.customers.domain.CustomerAddress;
import in.caffinogrand.api.customers.repository.CustomerAddressRepository;
import in.caffinogrand.api.customers.repository.CustomerRepository;
import in.caffinogrand.api.customers.web.CustomerDtos.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The logged-in customer's own data. Every method takes the customer id from the session, never
 * from the request, and every lookup is scoped by it: another customer's record is "not found".
 */
@Service
public class CustomerProfileService {

    private final CustomerRepository customers;
    private final CustomerAddressRepository addresses;
    private final AuditService audit;

    public CustomerProfileService(CustomerRepository customers, CustomerAddressRepository addresses, AuditService audit) {
        this.customers = customers;
        this.addresses = addresses;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public CustomerProfile profile(UUID customerId) {
        Customer c = customers.findById(customerId).orElseThrow(() -> ApiException.notFound("Customer"));
        return new CustomerProfile(c.getId(), c.getUser().getPhoneE164(), c.getFullName(), c.getEmail(),
                c.getVehicleNumber(), c.getVehicleDescription(), c.getCreatedAt());
    }

    @Transactional
    public CustomerProfile update(AuthPrincipal me, UpdateProfileRequest req) {
        Customer c = customers.findById(me.profileId()).orElseThrow(() -> ApiException.notFound("Customer"));
        if (req.fullName() != null) c.setFullName(blankToNull(req.fullName()));
        if (req.email() != null) c.setEmail(blankToNull(req.email()));
        if (req.vehicleNumber() != null) c.setVehicleNumber(normaliseVehicle(req.vehicleNumber()));
        if (req.vehicleDescription() != null) c.setVehicleDescription(blankToNull(req.vehicleDescription()));
        AfterCommit.run(() -> audit.record(AuditEvent.of(AuditActions.CUSTOMER_PROFILE_UPDATED, ActorType.CUSTOMER,
                me.userId(), "customer", me.profileId(), Map.of("fields", req.changedFields()))));
        return profile(c.getId());
    }

    @Transactional(readOnly = true)
    public List<AddressResponse> addresses(AuthPrincipal me) {
        return addresses.findByCustomerId(me.profileId()).stream().map(CustomerProfileService::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public AddressResponse address(AuthPrincipal me, UUID addressId) {
        return toResponse(owned(me, addressId));
    }

    @Transactional
    public AddressResponse addAddress(AuthPrincipal me, AddressRequest req) {
        Customer c = customers.getReferenceById(me.profileId());
        if (req.isDefault()) {
            addresses.findByCustomerId(me.profileId()).forEach(a -> a.setDefaultAddress(false));
            addresses.flush();
        }
        CustomerAddress a = new CustomerAddress(c);
        a.setLabel(blankToNull(req.label()));
        a.setLine1(req.line1().trim());
        a.setLine2(blankToNull(req.line2()));
        a.setLandmark(blankToNull(req.landmark()));
        a.setCity(req.city().trim());
        a.setState(req.state().trim());
        a.setPostalCode(req.postalCode().trim());
        a.setDefaultAddress(req.isDefault());
        return toResponse(addresses.save(a));
    }

    @Transactional
    public void deleteAddress(AuthPrincipal me, UUID addressId) {
        addresses.delete(owned(me, addressId));
    }

    private CustomerAddress owned(AuthPrincipal me, UUID addressId) {
        return addresses.findByIdAndCustomerId(addressId, me.profileId())
                .orElseThrow(() -> ApiException.notFound("Address"));
    }

    private static AddressResponse toResponse(CustomerAddress a) {
        return new AddressResponse(a.getId(), a.getLabel(), a.getLine1(), a.getLine2(), a.getLandmark(), a.getCity(),
                a.getState(), a.getPostalCode(), a.isDefaultAddress());
    }

    private static String normaliseVehicle(String v) {
        String s = v.replaceAll("\\s+", "").toUpperCase();
        return s.isEmpty() ? null : s;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
