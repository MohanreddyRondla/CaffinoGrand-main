package in.caffinogrand.api.common.security;

import in.caffinogrand.api.common.exception.ApiException;
import org.springframework.http.HttpStatus;

import java.util.regex.Pattern;

/** Indian mobile number handling. Numbers are stored in E.164 form (+91XXXXXXXXXX). */
public final class PhoneNumbers {

    private static final Pattern INDIAN_MOBILE = Pattern.compile("^[6-9][0-9]{9}$");

    private PhoneNumbers() {
    }

    /** Accepts "9876543210", "+91 98765 43210", "+919876543210" or "919876543210". */
    public static String normalizeIndianMobile(String input) {
        String digits = input == null ? "" : input.replaceAll("[\\s()-]", "");
        if (digits.startsWith("+91")) {
            digits = digits.substring(3);
        } else if (digits.length() == 12 && digits.startsWith("91")) {
            digits = digits.substring(2);
        }
        if (!INDIAN_MOBILE.matcher(digits).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PHONE", "Enter a valid 10-digit mobile number.");
        }
        return "+91" + digits;
    }

    /** "+919876543210" → "+91******3210". Used in responses and audit logs. */
    public static String mask(String e164) {
        if (e164 == null || e164.length() < 8) {
            return "***";
        }
        return e164.substring(0, 3) + "*".repeat(e164.length() - 7) + e164.substring(e164.length() - 4);
    }
}
