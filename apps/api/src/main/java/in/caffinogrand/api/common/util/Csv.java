package in.caffinogrand.api.common.util;

/**
 * Small RFC 4180 CSV writer for server-side exports (customers, reports).
 *
 * <p>Every cell is quoted, and a cell that a spreadsheet would treat as a formula (it starts with
 * {@code =}, {@code +}, {@code -}, {@code @}, a tab or a carriage return) is prefixed with an
 * apostrophe, so exported text such as a customer name can never run as a formula when the file is
 * opened (CSV / formula injection). Numbers passed as {@link Number} are written as they are.
 * The output starts with a UTF-8 byte-order mark so Excel reads Indian names and the rupee sign
 * correctly.
 */
public final class Csv {

    private static final String BOM = "﻿";
    private static final String LINE_END = "\r\n";
    private static final java.util.regex.Pattern PLAIN_NUMBER = java.util.regex.Pattern.compile("^-?\\d+(\\.\\d+)?$");

    private final StringBuilder out = new StringBuilder(BOM);
    private int rows;

    public Csv(String... header) {
        row((Object[]) header);
        rows = 0;
    }

    public Csv row(Object... cells) {
        for (int i = 0; i < cells.length; i++) {
            if (i > 0) out.append(',');
            out.append(cell(cells[i]));
        }
        out.append(LINE_END);
        rows++;
        return this;
    }

    /** Number of data rows written (the header is not counted). */
    public int rows() {
        return rows;
    }

    static String cell(Object value) {
        if (value == null) return "\"\"";
        if (value instanceof Number n) return n.toString();
        String text = neutralise(value.toString());
        return "\"" + text.replace("\"", "\"\"") + "\"";
    }

    /** Stops a spreadsheet from evaluating the cell. Also covers a formula hidden behind leading spaces. */
    static String neutralise(String text) {
        String trimmed = text.stripLeading();
        if (trimmed.isEmpty()) return text;
        // A plain number (for example a negative amount, "-70.00") is data, not a formula.
        if (PLAIN_NUMBER.matcher(text).matches()) return text;
        char first = trimmed.charAt(0);
        boolean risky = first == '=' || first == '+' || first == '-' || first == '@' || text.charAt(0) == '\t' || text.charAt(0) == '\r';
        return risky ? "'" + text : text;
    }

    @Override
    public String toString() {
        return out.toString();
    }
}
