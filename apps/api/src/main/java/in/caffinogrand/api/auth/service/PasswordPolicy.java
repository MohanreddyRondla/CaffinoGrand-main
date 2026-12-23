package in.caffinogrand.api.auth.service;

import in.caffinogrand.api.common.config.AuthProperties;
import in.caffinogrand.api.common.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;

/**
 * Staff password rules: length between min and max (BCrypt only uses 72 bytes), at least one
 * letter and one digit, not containing the email name, not a well-known weak password.
 */
@Component
public class PasswordPolicy {

    private static final Set<String> WEAK = Set.of(
            "password1234", "password@123", "admin@123456", "welcome@1234", "qwerty123456",
            "123456789012", "caffinogrand1", "caffino@1234", "iloveyou1234");

    private final AuthProperties.Password rules;

    public PasswordPolicy(AuthProperties props) {
        this.rules = props.password();
    }

    public void validate(String password, String email) {
        String problem = check(password, email);
        if (problem != null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "WEAK_PASSWORD", problem);
        }
    }

    private String check(String password, String email) {
        if (password == null || password.length() < rules.minLength()) {
            return "Use at least " + rules.minLength() + " characters.";
        }
        if (password.length() > rules.maxLength() || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            return "Use at most " + rules.maxLength() + " characters.";
        }
        if (!password.chars().anyMatch(Character::isLetter) || !password.chars().anyMatch(Character::isDigit)) {
            return "Include at least one letter and one number.";
        }
        String lower = password.toLowerCase(Locale.ROOT);
        if (WEAK.contains(lower)) {
            return "This password is too common. Choose another.";
        }
        if (email != null) {
            String name = email.toLowerCase(Locale.ROOT).split("@")[0];
            if (name.length() >= 4 && lower.contains(name)) {
                return "The password must not contain your email name.";
            }
        }
        return null;
    }
}
