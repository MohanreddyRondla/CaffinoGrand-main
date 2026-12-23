package in.caffinogrand.api.partyhall.web;

import in.caffinogrand.api.common.api.ApiResponse;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.common.security.CurrentUser;
import in.caffinogrand.api.partyhall.service.HallEnquiryService;
import in.caffinogrand.api.partyhall.web.HallDtos.CustomerEnquiry;
import in.caffinogrand.api.partyhall.web.HallDtos.DateSlots;
import in.caffinogrand.api.partyhall.web.HallDtos.EnquiryRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.HallInfo;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@Tag(name = "Party hall", description = "Public hall information and slot availability, and the logged-in customer's own enquiries. "
        + "Nothing is published until the hall capacity and at least one slot are configured. An enquiry is not a booking.")
public class PartyHallController {

    private final HallEnquiryService service;

    public PartyHallController(HallEnquiryService service) {
        this.service = service;
    }

    @GetMapping("/api/v1/public/party-hall")
    @Operation(summary = "Hall details, active packages, slots and policies (only configured values)")
    public ApiResponse<HallInfo> info() {
        return ApiResponse.ok(service.info());
    }

    @GetMapping("/api/v1/public/party-hall/availability")
    @Operation(summary = "The hall's slots on a date and whether each is free (not confirmed or held)")
    public ApiResponse<DateSlots> availability(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return ApiResponse.ok(service.availability(date));
    }

    @PostMapping("/api/v1/customers/me/party-hall/enquiries")
    @Operation(summary = "Send an enquiry (OTP-verified customers; the contact phone is the login number)",
            description = "201 for a new enquiry; 200 with the existing enquiry when the same request is repeated.")
    public ResponseEntity<ApiResponse<CustomerEnquiry>> submit(@Valid @RequestBody EnquiryRequest request) {
        AuthPrincipal me = CurrentUser.requireCustomer();
        HallEnquiryService.Result r = service.submit(me, request);
        return ResponseEntity.status(r.created() ? HttpStatus.CREATED : HttpStatus.OK).body(ApiResponse.ok(service.get(me, r.enquiryNumber())));
    }

    @GetMapping("/api/v1/customers/me/party-hall/enquiries/{enquiryNumber}")
    @Operation(summary = "One of my enquiries, with the quotation once sent (own enquiries only)")
    public ApiResponse<CustomerEnquiry> detail(@PathVariable long enquiryNumber) {
        return ApiResponse.ok(service.get(CurrentUser.requireCustomer(), enquiryNumber));
    }

    @PostMapping("/api/v1/customers/me/party-hall/enquiries/{enquiryNumber}/withdraw")
    @Operation(summary = "Withdraw an open enquiry (only while no payment has been received)")
    public ApiResponse<CustomerEnquiry> withdraw(@PathVariable long enquiryNumber) {
        return ApiResponse.ok(service.withdraw(CurrentUser.requireCustomer(), enquiryNumber));
    }
}
