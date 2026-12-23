package in.caffinogrand.api.orders.service;

import in.caffinogrand.api.common.config.OrderingProperties;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.UUID;

/**
 * Pickup handover codes.
 *
 * <p>The 6-digit code is derived as HMAC-SHA256(server secret, "handover|" + orderId), reduced to
 * six decimal digits. Nothing reversible is stored: the server can show the code to the customer who
 * owns the order and verify what staff type in, but a copy of the database alone reveals nothing.
 * Order ids are random UUIDs, so codes cannot be predicted from order numbers. Comparison is
 * constant-time; attempt limits and single use are enforced by the caller.
 */
@Component
public class HandoverCodes {

    private static final BigInteger MILLION = BigInteger.valueOf(1_000_000);

    private final SecretKeySpec key;

    public HandoverCodes(OrderingProperties props) {
        this.key = new SecretKeySpec(props.handoverSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    public String codeFor(UUID orderId) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            byte[] digest = mac.doFinal(("handover|" + orderId).getBytes(StandardCharsets.UTF_8));
            return String.format("%06d", new BigInteger(1, digest).mod(MILLION).intValue());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }

    public boolean matches(UUID orderId, String candidate) {
        if (candidate == null) return false;
        return MessageDigest.isEqual(codeFor(orderId).getBytes(StandardCharsets.US_ASCII),
                candidate.trim().getBytes(StandardCharsets.US_ASCII));
    }
}
