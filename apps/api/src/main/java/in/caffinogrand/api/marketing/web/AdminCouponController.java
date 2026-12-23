package in.caffinogrand.api.marketing.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.marketing.service.CouponAdminService;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponDetail;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponList;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponRequest;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponView;
import in.caffinogrand.api.marketing.web.CouponDtos.MenuOptions;
import in.caffinogrand.api.marketing.web.CouponDtos.StatusRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/coupons")
@PreAuthorize("hasAuthority('coupons.manage')")
@Tag(name = "Admin – Coupons", description = "Coupon codes, their rules, usage and redemption history (coupons.manage: Owner and Manager).")
public class AdminCouponController {

    private final CouponAdminService service;

    public AdminCouponController(CouponAdminService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "Coupons with totals",
            description = "q searches code and title; status = ACTIVE, SCHEDULED, EXPIRED, DISABLED or EXHAUSTED; sort = newest, oldest, discount or redemptions.")
    public ApiResponse<CouponList> list(@RequestParam(required = false) String q, @RequestParam(required = false) String status,
                                        @RequestParam(required = false) String sort) {
        return ApiResponse.ok(service.list(q, status, sort));
    }

    @GetMapping("/menu-options")
    @Operation(summary = "Categories and dishes for the 'applies to' pickers")
    public ApiResponse<MenuOptions> menuOptions() {
        return ApiResponse.ok(service.menuOptions());
    }

    @GetMapping("/{id}")
    @Operation(summary = "One coupon with analytics and redemption history, optionally for a date range")
    public ApiResponse<CouponDetail> detail(@PathVariable UUID id, @RequestParam(required = false) Instant from,
                                            @RequestParam(required = false) Instant to) {
        return ApiResponse.ok(service.detail(CurrentUser.requireStaff(), id, from, to));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a coupon (the code is stored in capitals and must be unique)")
    public ApiResponse<CouponView> create(@Valid @RequestBody CouponRequest request) {
        return ApiResponse.ok(service.create(CurrentUser.requireStaff(), request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Edit a coupon (the code cannot change once the coupon is on an order)")
    public ApiResponse<CouponView> update(@PathVariable UUID id, @Valid @RequestBody CouponRequest request) {
        return ApiResponse.ok(service.update(CurrentUser.requireStaff(), id, request));
    }

    @PostMapping("/{id}/status")
    @Operation(summary = "Enable or disable a coupon; a disabled coupon stops working at once")
    public ApiResponse<CouponView> status(@PathVariable UUID id, @RequestBody StatusRequest request) {
        return ApiResponse.ok(service.setActive(CurrentUser.requireStaff(), id, request.active()));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a coupon that no order has used (409 COUPON_HAS_HISTORY otherwise: disable it)")
    public ApiResponse<Void> delete(@PathVariable UUID id) {
        service.delete(CurrentUser.requireStaff(), id);
        return ApiResponse.ok(null);
    }
}
