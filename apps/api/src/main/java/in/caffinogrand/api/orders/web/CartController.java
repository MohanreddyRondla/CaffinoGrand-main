package in.caffinogrand.api.orders.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.common.security.RateLimiter;
import in.caffinogrand.api.common.security.RequestContext;
import in.caffinogrand.api.orders.service.CartService;
import in.caffinogrand.api.orders.service.OrderingInfoService;
import in.caffinogrand.api.orders.web.OrderDtos.CouponOffer;
import in.caffinogrand.api.orders.web.OrderDtos.OrderingOptions;
import in.caffinogrand.api.orders.web.OrderDtos.QuoteRequest;
import in.caffinogrand.api.orders.web.OrderDtos.QuoteResponse;
import in.caffinogrand.api.orders.web.OrderDtos.SavedCart;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

@RestController
@Tag(name = "Cart", description = "Cart pricing and validation against the live menu, ordering options, and the saved cart of a logged-in customer.")
public class CartController {

    private final CartService carts;
    private final OrderingInfoService ordering;
    private final RateLimiter rateLimiter;

    public CartController(CartService carts, OrderingInfoService ordering, RateLimiter rateLimiter) {
        this.carts = carts;
        this.ordering = ordering;
        this.rateLimiter = rateLimiter;
    }

    @PostMapping("/api/v1/cart/quote")
    @Operation(summary = "Price and validate cart lines",
            description = "Public. Prices come only from the database. Lines that cannot be ordered are reported with a reason; "
                    + "coupons need a logged-in customer.")
    public ApiResponse<QuoteResponse> quote(@Valid @RequestBody QuoteRequest request) {
        rateLimiter.consume("cart-quote", RequestContext.clientIp(), 60, Duration.ofMinutes(1));
        AuthPrincipal me = CurrentUser.find().filter(AuthPrincipal::isCustomer).orElse(null);
        return ApiResponse.ok(carts.quote(request.lines(), request.couponCode(), request.fulfilmentType(), me));
    }

    @PostMapping("/api/v1/cart/offers")
    @Operation(summary = "Available offers for a cart",
            description = "Public. Coupons the restaurant chose to list, with whether this cart qualifies. Unlisted codes are never returned.")
    public ApiResponse<List<CouponOffer>> offers(@Valid @RequestBody QuoteRequest request) {
        rateLimiter.consume("cart-quote", RequestContext.clientIp(), 60, Duration.ofMinutes(1));
        AuthPrincipal me = CurrentUser.find().filter(AuthPrincipal::isCustomer).orElse(null);
        return ApiResponse.ok(carts.offers(request.lines(), request.fulfilmentType(), me));
    }

    @GetMapping("/api/v1/public/ordering")
    @Operation(summary = "Ordering options", description = "Open or paused, pickup and payment methods, ASAP estimate and pickup slots.")
    public ApiResponse<OrderingOptions> options(@RequestParam(name = "items", required = false) List<UUID> items) {
        return ApiResponse.ok(ordering.options(items));
    }

    @GetMapping("/api/v1/customers/me/cart")
    @Operation(summary = "Saved cart of the logged-in customer (menu ids and quantities only)")
    public ApiResponse<SavedCart> saved() {
        return ApiResponse.ok(carts.saved(CurrentUser.requireCustomer()));
    }

    @PutMapping("/api/v1/customers/me/cart")
    @Operation(summary = "Replace the saved cart")
    public ApiResponse<SavedCart> save(@Valid @RequestBody SavedCart cart) {
        return ApiResponse.ok(carts.save(CurrentUser.requireCustomer(), cart));
    }
}
