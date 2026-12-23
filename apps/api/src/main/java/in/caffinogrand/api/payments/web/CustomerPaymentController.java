package in.caffinogrand.api.payments.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.orders.service.CustomerOrderService;
import in.caffinogrand.api.orders.web.OrderDtos.CustomerOrder;
import in.caffinogrand.api.partyhall.service.HallEnquiryService;
import in.caffinogrand.api.partyhall.web.HallDtos.CustomerEnquiry;
import in.caffinogrand.api.payments.service.OnlinePaymentService;
import in.caffinogrand.api.payments.web.PaymentDtos.CheckoutSession;
import in.caffinogrand.api.payments.web.PaymentDtos.HallPayRequest;
import in.caffinogrand.api.payments.web.PaymentDtos.VerifyRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Customer online payments for their own orders and party hall enquiries. "checkout" returns what
 * Razorpay Checkout needs (public key id only); "verify" hands back Checkout's result, which the server
 * checks with Razorpay before anything changes. Both return 404 for someone else's order / enquiry.
 */
@RestController
@Tag(name = "Customer – Payments", description = "Pay online for own orders and party hall enquiries (Razorpay).")
public class CustomerPaymentController {

    private final OnlinePaymentService payments;
    private final CustomerOrderService orders;
    private final HallEnquiryService enquiries;

    public CustomerPaymentController(OnlinePaymentService payments, CustomerOrderService orders, HallEnquiryService enquiries) {
        this.payments = payments;
        this.orders = orders;
        this.enquiries = enquiries;
    }

    @PostMapping("/api/v1/customers/me/orders/{orderNumber}/payment/checkout")
    @Operation(summary = "Open (or retry) online payment for an unpaid order")
    public ApiResponse<CheckoutSession> orderCheckout(@PathVariable long orderNumber) {
        return ApiResponse.ok(payments.startOrder(CurrentUser.requireCustomer(), orderNumber));
    }

    @PostMapping("/api/v1/customers/me/orders/{orderNumber}/payment/verify")
    @Operation(summary = "Hand back the Razorpay Checkout result; the server confirms it with Razorpay")
    public ApiResponse<CustomerOrder> orderVerify(@PathVariable long orderNumber, @Valid @RequestBody VerifyRequest request) {
        AuthPrincipal me = CurrentUser.requireCustomer();
        payments.verifyOrder(me, orderNumber, request);
        return ApiResponse.ok(orders.detail(me, orderNumber));
    }

    @PostMapping("/api/v1/customers/me/party-hall/enquiries/{enquiryNumber}/payment/checkout")
    @Operation(summary = "Pay the party hall advance or balance online")
    public ApiResponse<CheckoutSession> hallCheckout(@PathVariable long enquiryNumber, @Valid @RequestBody HallPayRequest request) {
        return ApiResponse.ok(payments.startHall(CurrentUser.requireCustomer(), enquiryNumber, request.kind()));
    }

    @PostMapping("/api/v1/customers/me/party-hall/enquiries/{enquiryNumber}/payment/verify")
    @Operation(summary = "Hand back the Razorpay Checkout result for a party hall payment")
    public ApiResponse<CustomerEnquiry> hallVerify(@PathVariable long enquiryNumber, @Valid @RequestBody VerifyRequest request) {
        AuthPrincipal me = CurrentUser.requireCustomer();
        payments.verifyHall(me, enquiryNumber, request);
        return ApiResponse.ok(enquiries.get(me, enquiryNumber));
    }
}
