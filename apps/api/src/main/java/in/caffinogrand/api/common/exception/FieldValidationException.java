package in.caffinogrand.api.common.exception;

import org.springframework.http.HttpStatus;

/** A business validation failure on one request field, reported in the standard VALIDATION_FAILED shape. */
public class FieldValidationException extends ApiException {

    private final String field;

    public FieldValidationException(String field, String message) {
        super(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", message);
        this.field = field;
    }

    public String field() {
        return field;
    }
}
