package in.caffinogrand.api.common.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Money helpers. Amounts are BigDecimal with 2 decimal places, never float/double. */
public final class Money {

    public static final String DEFAULT_CURRENCY = "INR";
    public static final int SCALE = 2;

    private Money() {
    }

    public static BigDecimal of(String amount) {
        return new BigDecimal(amount).setScale(SCALE, RoundingMode.UNNECESSARY);
    }

    public static BigDecimal round(BigDecimal amount) {
        return amount.setScale(SCALE, RoundingMode.HALF_UP);
    }

    /** Razorpay works in the smallest currency unit (paise). */
    public static long toPaise(BigDecimal amount) {
        return amount.setScale(SCALE, RoundingMode.UNNECESSARY).movePointRight(SCALE).longValueExact();
    }
}
