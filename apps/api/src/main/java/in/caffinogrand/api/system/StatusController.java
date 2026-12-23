package in.caffinogrand.api.system;

import in.caffinogrand.api.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public status endpoint. The frontend calls it to confirm that it can reach the API. It returns no
 * infrastructure details; database health is reported by /actuator/health.
 */
@RestController
@RequestMapping("/api/v1/public")
@Tag(name = "System")
public class StatusController {

    private final StatusService statusService;

    public StatusController(StatusService statusService) {
        this.statusService = statusService;
    }

    @GetMapping("/status")
    @Operation(summary = "API and database reachability")
    public ApiResponse<StatusService.Status> status() {
        return ApiResponse.ok(statusService.status());
    }
}
