package in.caffinogrand.api.kitchen.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.kitchen.service.KitchenOrderService;
import in.caffinogrand.api.orders.web.OrderDtos.Board;
import in.caffinogrand.api.orders.web.OrderDtos.CashPaymentRequest;
import in.caffinogrand.api.orders.web.OrderDtos.HandoverRequest;
import in.caffinogrand.api.orders.web.OrderDtos.OrderingStatus;
import in.caffinogrand.api.orders.web.OrderDtos.RejectRequest;
import in.caffinogrand.api.orders.web.OrderDtos.StaffOrder;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin")
@Tag(name = "Admin – Orders", description = "Orders board for the kitchen and counter. Every action is permission-checked: "
        + "orders.view, orders.accept, orders.prepare, orders.reject, orders.collect_payment, orders.hand_over, orders.pause.")
public class AdminOrderController {

    private final KitchenOrderService kitchen;

    public AdminOrderController(KitchenOrderService kitchen) {
        this.kitchen = kitchen;
    }

    @GetMapping("/orders")
    @PreAuthorize("hasAuthority('orders.view')")
    @Operation(summary = "Orders board: live orders and today's closed ones")
    public ApiResponse<Board> board() {
        return ApiResponse.ok(kitchen.board());
    }

    @GetMapping("/orders/{orderNumber}")
    @PreAuthorize("hasAuthority('orders.view')")
    @Operation(summary = "Order details with the actions this staff member may take")
    public ApiResponse<StaffOrder> detail(@PathVariable long orderNumber) {
        return ApiResponse.ok(kitchen.detail(CurrentUser.requireStaff(), orderNumber));
    }

    @PostMapping("/orders/{orderNumber}/accept")
    @PreAuthorize("hasAuthority('orders.accept')")
    @Operation(summary = "Accept a new order")
    public ApiResponse<StaffOrder> accept(@PathVariable long orderNumber) {
        return ApiResponse.ok(kitchen.accept(CurrentUser.requireStaff(), orderNumber));
    }

    @PostMapping("/orders/{orderNumber}/start-preparing")
    @PreAuthorize("hasAuthority('orders.prepare')")
    @Operation(summary = "Start preparing an accepted order")
    public ApiResponse<StaffOrder> startPreparing(@PathVariable long orderNumber) {
        return ApiResponse.ok(kitchen.startPreparing(CurrentUser.requireStaff(), orderNumber));
    }

    @PostMapping("/orders/{orderNumber}/ready")
    @PreAuthorize("hasAuthority('orders.prepare')")
    @Operation(summary = "Mark an order ready for pickup")
    public ApiResponse<StaffOrder> ready(@PathVariable long orderNumber) {
        return ApiResponse.ok(kitchen.markReady(CurrentUser.requireStaff(), orderNumber));
    }

    @PostMapping("/orders/{orderNumber}/reject")
    @PreAuthorize("hasAuthority('orders.reject')")
    @Operation(summary = "Reject an order (reason required)")
    public ApiResponse<StaffOrder> reject(@PathVariable long orderNumber, @Valid @RequestBody RejectRequest request) {
        return ApiResponse.ok(kitchen.reject(CurrentUser.requireStaff(), orderNumber, request.reason()));
    }

    @PostMapping("/orders/{orderNumber}/payments/counter")
    @PreAuthorize("hasAuthority('orders.collect_payment')")
    @Operation(summary = "Record cash (or UPI at the counter) collected at pickup",
            description = "The amount must equal the order total. A second collection is refused.")
    public ApiResponse<StaffOrder> collect(@PathVariable long orderNumber, @Valid @RequestBody CashPaymentRequest request) {
        return ApiResponse.ok(kitchen.collectPayment(CurrentUser.requireStaff(), orderNumber, request.amount(), request.method()));
    }

    @PostMapping("/orders/{orderNumber}/handover")
    @PreAuthorize("hasAuthority('orders.hand_over')")
    @Operation(summary = "Verify the pickup code from the customer and complete the order",
            description = "The order must be ready and paid. Wrong codes are counted and limited per order.")
    public ApiResponse<StaffOrder> handover(@PathVariable long orderNumber, @Valid @RequestBody HandoverRequest request) {
        return ApiResponse.ok(kitchen.handOver(CurrentUser.requireStaff(), orderNumber, request.code()));
    }

    @GetMapping("/ordering/status")
    @PreAuthorize("hasAuthority('orders.view')")
    @Operation(summary = "Whether new online orders are being accepted")
    public ApiResponse<OrderingStatus> status() {
        return ApiResponse.ok(new OrderingStatus(kitchen.acceptingOrders()));
    }

    @PutMapping("/ordering/status")
    @PreAuthorize("hasAuthority('orders.pause')")
    @Operation(summary = "Pause or resume new online orders")
    public ApiResponse<OrderingStatus> setStatus(@Valid @RequestBody OrderingStatus request) {
        return ApiResponse.ok(new OrderingStatus(kitchen.setAcceptingOrders(CurrentUser.requireStaff(), request.acceptingOrders())));
    }
}
