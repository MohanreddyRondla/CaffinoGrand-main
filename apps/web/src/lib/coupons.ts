import { api } from "./api";

/**
 * Admin coupon management (coupons.manage). Every rule is enforced on the server; this file only
 * describes the shapes and a few display helpers. The customer side lives in lib/orders.ts.
 */

export type CouponStatus = "ACTIVE" | "SCHEDULED" | "EXPIRED" | "DISABLED" | "EXHAUSTED";
export type DiscountType = "PERCENT" | "FLAT";
export type PickupScope = "BOTH" | "SELF_PICKUP" | "DRIVE_IN";

export type AdminCoupon = {
  id: string;
  code: string;
  name: string | null;
  description: string | null;
  internalNotes: string | null;
  discountType: DiscountType;
  discountValue: string;
  maxDiscountAmount: string | null;
  /** "10% off, up to ₹150": worked out by the server. */
  headline: string;
  minOrderAmount: string | null;
  maxOrderAmount: string | null;
  validFrom: string | null;
  validUntil: string | null;
  usageLimitTotal: number | null;
  usageLimitPerCustomer: number | null;
  fulfilmentScope: PickupScope;
  minItemQuantity: number | null;
  excludeDiscountedItems: boolean;
  listed: boolean;
  active: boolean;
  includeCategoryIds: string[];
  includeItemIds: string[];
  excludeCategoryIds: string[];
  excludeItemIds: string[];
  status: CouponStatus;
  redemptions: number;
  discountGiven: string;
  /** True once any order has used it: it can then be disabled but not deleted, and its code is fixed. */
  used: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CouponInput = {
  code: string;
  name: string | null;
  description: string | null;
  internalNotes: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number | null;
  maxOrderAmount: number | null;
  validFrom: string | null;
  validUntil: string | null;
  usageLimitTotal: number | null;
  usageLimitPerCustomer: number | null;
  fulfilmentScope: PickupScope;
  minItemQuantity: number | null;
  excludeDiscountedItems: boolean;
  listed: boolean;
  active: boolean;
  includeCategoryIds: string[];
  includeItemIds: string[];
  excludeCategoryIds: string[];
  excludeItemIds: string[];
};

export type CouponSummary = {
  total: number; active: number; scheduled: number; expired: number; disabled: number; exhausted: number;
  redemptions: number; discountGiven: string;
};

export type CouponList = { summary: CouponSummary; coupons: AdminCoupon[] };

export type CouponAnalytics = {
  redemptions: number; reversed: number; uniqueCustomers: number; orderValue: string; discountGiven: string;
  averageOrderValue: string | null;
};

export type RedemptionRow = {
  orderNumber: number; customerName: string; customerPhone: string | null; redeemedAt: string;
  discountAmount: string; orderSubtotal: string; orderTotal: string; status: "APPLIED" | "REVERSED"; orderStatus: string;
};

export type CouponDetail = { coupon: AdminCoupon; analytics: CouponAnalytics; redemptions: RedemptionRow[]; from: string | null; to: string | null };

export type MenuOptions = {
  categories: { id: string; name: string; active: boolean }[];
  items: { id: string; name: string; categoryId: string }[];
};

export type CouponSort = "newest" | "oldest" | "discount" | "redemptions";

const A = "/api/v1/admin/coupons";

export const adminCouponApi = {
  list: (p: { q?: string; status?: string; sort?: CouponSort }) => {
    const qs = new URLSearchParams();
    if (p.q) qs.set("q", p.q);
    if (p.status && p.status !== "ALL") qs.set("status", p.status);
    if (p.sort) qs.set("sort", p.sort);
    const s = qs.toString();
    return api<CouponList>("GET", s ? `${A}?${s}` : A);
  },
  menuOptions: () => api<MenuOptions>("GET", `${A}/menu-options`),
  detail: (id: string, range?: { from?: string | null; to?: string | null }) => {
    const qs = new URLSearchParams();
    if (range?.from) qs.set("from", range.from);
    if (range?.to) qs.set("to", range.to);
    const s = qs.toString();
    return api<CouponDetail>("GET", `${A}/${id}${s ? `?${s}` : ""}`);
  },
  create: (c: CouponInput) => api<AdminCoupon>("POST", A, c),
  update: (id: string, c: CouponInput) => api<AdminCoupon>("PUT", `${A}/${id}`, c),
  setActive: (id: string, active: boolean) => api<AdminCoupon>("POST", `${A}/${id}/status`, { active }),
  /** Only an unused coupon can be deleted (409 COUPON_HAS_HISTORY otherwise: disable it). */
  remove: (id: string) => api<null>("DELETE", `${A}/${id}`),
};

export const COUPON_STATUS_LABEL: Record<CouponStatus, string> = {
  ACTIVE: "Active", SCHEDULED: "Scheduled", EXPIRED: "Expired", DISABLED: "Disabled", EXHAUSTED: "Exhausted",
};

export const PICKUP_LABEL: Record<PickupScope, string> = {
  BOTH: "Self pickup and drive-in", SELF_PICKUP: "Self pickup only", DRIVE_IN: "Drive-in pickup only",
};

// ---------------------------------------------------------------- restaurant time (IST)
// The restaurant works in Indian time whatever the device's clock says, so dates typed in the admin are
// read as IST and stored as exact instants.

const IST = "Asia/Kolkata";

/** An instant as the value of a datetime-local input, in restaurant time ("2026-11-20T09:00"). */
export function toIstInput(iso: string | null): string {
  if (!iso) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** A datetime-local value typed in restaurant time, as an exact instant. Empty or unreadable = null. */
export function fromIstInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const d = new Date(`${value.slice(0, 16)}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** "20 Nov 2026, 9:00 am" in restaurant time. */
export function formatIstDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
    .format(new Date(iso));
}

function shortDay(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short" }).format(new Date(iso));
}

/** The validity column: "20 Nov – 30 Nov", "From 20 Nov", "Until 30 Nov" or "No end date". */
export function validityLabel(c: Pick<AdminCoupon, "validFrom" | "validUntil">): string {
  if (c.validFrom && c.validUntil) return `${shortDay(c.validFrom)} – ${shortDay(c.validUntil)}`;
  if (c.validFrom) return `From ${shortDay(c.validFrom)}`;
  if (c.validUntil) return `Until ${shortDay(c.validUntil)}`;
  return "No end date";
}

/** "12 / 100" or "12" when there is no limit. */
export function usageLabel(c: Pick<AdminCoupon, "redemptions" | "usageLimitTotal">): string {
  return c.usageLimitTotal === null ? String(c.redemptions) : `${c.redemptions} / ${c.usageLimitTotal}`;
}

/** Redemption history as a CSV file's text (what is on screen, nothing more). */
export function redemptionsCsv(code: string, rows: RedemptionRow[]): string {
  const cell = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    // Leading = + - @ would be run as a formula by spreadsheet programs.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const head = ["Coupon", "Order", "Customer", "Mobile", "Redeemed at (IST)", "Discount", "Order subtotal", "Order total", "Redemption", "Order status"];
  const body = rows.map((r) => [code, `#${r.orderNumber}`, r.customerName, r.customerPhone, formatIstDateTime(r.redeemedAt), r.discountAmount,
    r.orderSubtotal, r.orderTotal, r.status === "APPLIED" ? "Redeemed" : "Reversed", r.orderStatus].map(cell).join(","));
  return [head.join(","), ...body].join("\r\n");
}
