package in.caffinogrand.api.auth.service;

import in.caffinogrand.api.auth.domain.VerificationPurpose;
import in.caffinogrand.api.common.config.AuthProperties;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;

/**
 * OTP generation and hashing.
 * <ul>
 *   <li>Codes come from {@link SecureRandom}, uniformly distributed, zero-padded.</li>
 *   <li>Only HMAC-SHA256(secret, phone | purpose | code) is stored. Because the phone and purpose
 *       are bound into the hash, a code cannot be reused for another number or purpose, and a
 *       stolen database cannot be brute-forced without the server secret.</li>
 *   <li>Comparison is constant-time.</li>
 * </ul>
 */
@Component
public class OtpCodes {

    private final SecureRandom random = new SecureRandom();
    private final SecretKeySpec key;
    private final int length;

    public OtpCodes(AuthProperties props) {
        this.key = new SecretKeySpec(props.otp().hmacSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        this.length = props.otp().length();
    }

    public String generate() {
        int bound = (int) Math.pow(10, length);
        return String.format("%0" + length + "d", random.nextInt(bound));
    }

    public String hash(String phoneE164, VerificationPurpose purpose, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            byte[] digest = mac.doFinal((phoneE164 + "|" + purpose.name() + "|" + code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }

    public boolean matches(String storedHash, String phoneE164, VerificationPurpose purpose, String code) {
        byte[] expected = storedHash.getBytes(StandardCharsets.US_ASCII);
        byte[] actual = hash(phoneE164, purpose, code).getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(expected, actual);
    }
}
