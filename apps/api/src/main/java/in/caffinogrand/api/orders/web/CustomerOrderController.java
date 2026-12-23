package in.caffinogrand.api.orders.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.orders.service.CheckoutService;
import in.caffinogrand.api.orders.service.CustomerOrderService;
import in.caffinogrand.api.orders.web.OrderDtos.CancelRequest;
import in.caffinogrand.api.orders.web.OrderDtos.CustomerOrder;
import in.caffinogrand.api.orders.web.OrderDtos.PlaceOrderRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/customers/me/orders")
@Tag(name = "Customer – Orders", description = "Place, track and cancel the logged-in customer's own pickup orders.")
public class CustomerOrderController {

    private final CheckoutService checkout;
    private final CustomerOrderService orders;

    public CustomerOrderController(CheckoutService checkout, CustomerOrderService orders) {
        this.checkout = checkout;
        this.orders = orders;
    }

    @PostMapping
    @Operation(summary = "Place an order",
            description = "Requires an Idempotency-Key header (a UUID per checkout). Repeating the same request returns the "
                    + "same order (200); a new order returns 201. All prices are recalculated on the server; expectedTotal "
                    + "must match or PRICE_CHANGED is returned.")
    public ResponseEntity<ApiResponse<CustomerOrder>> place(
            @Parameter(description = "Unique per checkout attempt") @RequestHeader(name = "Idempotency-Key", required = false) String key,
            @Valid @RequestBody PlaceOrderRequest request) {
        AuthPrincipal me = CurrentUser.requireCustomer();
        CheckoutService.Result result = checkout.place(me, key, request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(ApiResponse.ok(orders.detail(me, result.orderNumber())));
    }

    @GetMapping("/{orderNumber}")
    @Operation(summary = "Order details and tracking (own orders only)")
    public ApiResponse<CustomerOrder> detail(@PathVariable long orderNumber) {
        return ApiResponse.ok(orders.detail(CurrentUser.requireCustomer(), orderNumber));
    }

    @PostMapping("/{orderNumber}/cancel")
    @Operation(summary = "Cancel an order the kitchen has not accepted yet (unpaid only)")
    public ApiResponse<CustomerOrder> cancel(@PathVariable long orderNumber,
                                             @Valid @RequestBody(required = false) CancelRequest request) {
        return ApiResponse.ok(orders.cancel(CurrentUser.requireCustomer(), orderNumber, request == null ? null : request.reason()));
    }

    @PostMapping("/{orderNumber}/arrived")
    @Operation(summary = "Drive-in: tell the restaurant you have arrived (order must be ready)")
    public ApiResponse<CustomerOrder> arrived(@PathVariable long orderNumber) {
        return ApiResponse.ok(orders.arrived(CurrentUser.requireCustomer(), orderNumber));
    }
}
