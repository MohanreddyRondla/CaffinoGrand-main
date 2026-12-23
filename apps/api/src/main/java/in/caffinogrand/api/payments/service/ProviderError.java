package in.caffinogrand.api.payments.service;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Why the payment provider refused a request, as reported in its error body (Razorpay:
 * {@code {"error":{"code","description","source","step","reason","field"}}}), kept for diagnosis.
 *
 * <p>Sanitised on creation: only short, plain values are kept. Anything that looks like personal or payment data
 * (email, phone, card / account / long numbers, provider ids, key ids, URLs) is replaced with "[redacted]".
 * Metadata objects are never kept. Never contains credentials: those are not part of an error body, and key ids
 * are redacted as well.
 */
public record ProviderError(Integer httpStatus, String code, String description, String source, String step, String reason,
                            String field) {

    static final String REDACTED = "[redacted]";
    private static final int MAX = 120;
    private static final Pattern ALLOWED = Pattern.compile("^[\\p{L}\\p{N} _.,:;'()/&%+-]*$");
    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+");
    private static final Pattern LONG_NUMBER = Pattern.compile("\\d[\\d -]{5,}\\d");
    private static final Pattern PROVIDER_ID = Pattern.compile("\\b(?:rzp|pay|order|rfnd|cust|acc|evt|inv|plan|sub)_(?:test_|live_)?[A-Za-z0-9]{6,}", Pattern.CASE_INSENSITIVE);
    private static final Pattern URL = Pattern.compile("https?://\\S+", Pattern.CASE_INSENSITIVE);

    public static ProviderError of(Integer httpStatus, String code, String description, String source, String step, String reason,
                                   String field) {
        return new ProviderError(httpStatus, clean(code), clean(description), clean(source), clean(step), clean(reason), clean(field));
    }

    /** Short, plain text only; personal / payment data and anything unexpected is redacted. */
    static String clean(String value) {
        if (value == null) return null;
        String v = value.strip();
        if (v.isEmpty() || v.equalsIgnoreCase("NA") || v.equalsIgnoreCase("null")) return null;
        v = URL.matcher(v).replaceAll(REDACTED);
        v = EMAIL.matcher(v).replaceAll(REDACTED);
        v = PROVIDER_ID.matcher(v).replaceAll(REDACTED);
        v = LONG_NUMBER.matcher(v).replaceAll(REDACTED);
        v = v.replaceAll("[\\r\\n\\t]+", " ");
        if (!ALLOWED.matcher(v.replace(REDACTED, "")).matches()) return REDACTED;
        return v.length() > MAX ? v.substring(0, MAX) + "…" : v;
    }

    public boolean isEmpty() {
        return code == null && source == null && step == null && reason == null && field == null;
    }

    /** One line for logs and the admin view, e.g. "HTTP 400 · BAD_REQUEST_ERROR · source=business · step=… · reason=…". */
    public String summary() {
        StringBuilder sb = new StringBuilder();
        if (httpStatus != null) sb.append("HTTP ").append(httpStatus);
        append(sb, null, code);
        append(sb, "source", source);
        append(sb, "step", step);
        append(sb, "reason", reason);
        append(sb, "field", field);
        return sb.toString();
    }

    public Map<String, Object> asMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        if (httpStatus != null) m.put("httpStatus", httpStatus);
        if (code != null) m.put("code", code);
        if (description != null) m.put("description", description);
        if (source != null) m.put("source", source);
        if (step != null) m.put("step", step);
        if (reason != null) m.put("reason", reason);
        if (field != null) m.put("field", field);
        return m;
    }

    private static void append(StringBuilder sb, String label, String value) {
        if (value == null) return;
        if (!sb.isEmpty()) sb.append(" · ");
        if (label != null) sb.append(label.toLowerCase(Locale.ROOT)).append('=');
        sb.append(value);
    }
}
