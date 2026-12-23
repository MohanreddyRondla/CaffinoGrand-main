package in.caffinogrand.api.common.api;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;

/**
 * Envelope used by every REST endpoint so the frontend can handle responses the same way everywhere.
 *
 * <pre>
 * { "success": true,  "data": {...},                         "timestamp": "..." }
 * { "success": false, "error": { "code": "...", "message": "...", "fields": [...] }, "timestamp": "..." }
 * </pre>
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiResponse<T>(boolean success, T data, ApiError error, Instant timestamp) {

    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(true, data, null, Instant.now());
    }

    public static ApiResponse<Void> failure(String code, String message) {
        return new ApiResponse<>(false, null, new ApiError(code, message, null), Instant.now());
    }

    public static ApiResponse<Void> failure(String code, String message, List<FieldViolation> fields) {
        return new ApiResponse<>(false, null, new ApiError(code, message, fields), Instant.now());
    }

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record ApiError(String code, String message, List<FieldViolation> fields) {
    }

    public record FieldViolation(String field, String message) {
    }
}
