package in.caffinogrand.api.auth.web;

import in.caffinogrand.api.auth.web.AuthDtos.CsrfInfo;
import in.caffinogrand.api.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Auth – CSRF")
public class CsrfController {

    /**
     * Makes sure the XSRF-TOKEN cookie is set. The frontend reads that cookie and sends its value in
     * the X-XSRF-TOKEN header on every POST/PUT/PATCH/DELETE. The token itself is not returned here.
     */
    @GetMapping("/api/v1/auth/csrf")
    @Operation(summary = "Issue the CSRF cookie", description = "Call once before the first state-changing request.")
    public ApiResponse<CsrfInfo> csrf(CsrfToken token) {
        token.getToken(); // forces the cookie to be written
        return ApiResponse.ok(new CsrfInfo("XSRF-TOKEN", token.getHeaderName()));
    }
}
