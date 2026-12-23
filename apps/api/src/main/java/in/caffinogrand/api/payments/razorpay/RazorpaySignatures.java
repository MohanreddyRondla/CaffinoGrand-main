package in.caffinogrand.api.payments.razorpay;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Razorpay signatures (HMAC-SHA256, lower-case hex), compared in constant time.
 * <ul>
 *   <li>Checkout: HMAC(key secret, order_id + "|" + payment_id)</li>
 *   <li>Webhook: HMAC(webhook secret, raw request body)</li>
 * </ul>
 */
public final class RazorpaySignatures {

    private RazorpaySignatures() {
    }

    public static String hmacHex(String secret, byte[] data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(data));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 unavailable", e);
        }
    }

    public static boolean checkoutValid(String keySecret, String orderId, String paymentId, String signature) {
        if (keySecret == null || orderId == null || paymentId == null || signature == null) return false;
        return equal(hmacHex(keySecret, (orderId + "|" + paymentId).getBytes(StandardCharsets.UTF_8)), signature);
    }

    public static boolean webhookValid(String webhookSecret, byte[] body, String signature) {
        if (webhookSecret == null || body == null || signature == null) return false;
        return equal(hmacHex(webhookSecret, body), signature);
    }

    private static boolean equal(String expected, String given) {
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII),
                given.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.US_ASCII));
    }
}
