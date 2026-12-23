/**
 * Display formatting for India (en-IN, Asia/Kolkata). Amounts arrive from the API as strings or
 * numbers with two decimals (BigDecimal on the server); they are only formatted here, never
 * calculated, so no floating-point arithmetic touches money in the browser.
 */

const TIME_ZONE = "Asia/Kolkata";

// Whole rupees print without decimals ("₹1,250"); anything else always shows two ("₹25.50", never "₹25.5").
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "₹1,250" / "₹1,250.50". Returns null for a missing amount: callers decide what to show. */
export function formatInr(amount: string | number | null | undefined): string | null {
  if (amount === null || amount === undefined || amount === "") return null;
  const n = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(n)) return null;
  return Number.isInteger(n) ? inrWhole.format(n) : inr.format(n);
}

export function formatDate(iso: string | Date, style: "medium" | "long" | "short" = "medium"): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: style, timeZone: TIME_ZONE }).format(new Date(iso));
}

export function formatTime(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TIME_ZONE })
    .format(new Date(iso))
    .toUpperCase();
}

/** "+91 98765 43210" from "+919876543210". */
export function formatIndianPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}
