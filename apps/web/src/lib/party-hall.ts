import type { HallOnlinePayment, HallPaymentLine } from "./payments";
import { useEffect, useState } from "react";
import { api } from "./api";

/**
 * Party hall enquiry API (Phase 8). Capacity, packages, prices, slots and policies all come from the
 * owner's configuration through the API; nothing here is hard-coded. Amounts are decimal strings.
 */

export type HallPackage = {
  id: string;
  name: string;
  description: string | null;
  inclusions: string[];
  pricePerPerson: string | null;
  minGuests: number | null;
  active: boolean;
  sortOrder: number;
};

export type WeeklySlot = { dayOfWeek: number; opensAt: string; closesAt: string; closesNextDay: boolean };

export type HallInfo = {
  open: boolean;
  name: string | null;
  description: string | null;
  minGuests: number | null;
  maxGuests: number | null;
  packages: HallPackage[];
  slots: WeeklySlot[];
  minNoticeDays: number | null;
  earliestDate: string | null;
  advanceType: "PERCENT" | "FIXED" | null;
  advanceValue: string | null;
  cancellationPolicy: string | null;
};

export type HallSlot = { startsAt: string; endsAt: string; available: boolean };

export const EVENT_TYPES = [
  { value: "BIRTHDAY", label: "Birthday" },
  { value: "ANNIVERSARY", label: "Anniversary" },
  { value: "CORPORATE", label: "Corporate" },
  { value: "FAMILY_FUNCTION", label: "Family function" },
  { value: "OTHER", label: "Other" },
] as const;

export type EventType = (typeof EVENT_TYPES)[number]["value"];

export const eventLabel = (v: string) => EVENT_TYPES.find((e) => e.value === v)?.label ?? v;

export type Quotation = {
  quotedAmount: string;
  advanceRequired: string | null;
  advancePaid: string;
  note: string | null;
  sentAt: string | null;
  holdExpiresAt: string | null;
};

export type TimelineEntry = { status: string; at: string; note: string | null };

export type CustomerEnquiry = {
  enquiryNumber: number;
  status: string;
  eventType: string;
  eventDate: string;
  startsAt: string;
  endsAt: string;
  guestCount: number;
  packageName: string | null;
  packagePricePerPerson: string | null;
  estimate: string | null;
  budgetPerPerson: string | null;
  contactName: string;
  contactPhone: string;
  contactEmail: string | null;
  requirements: string | null;
  quotation: Quotation | null;
  lostReason: string | null;
  cancellationPolicy: string | null;
  canWithdraw: boolean;
  timeline: TimelineEntry[];
  /** What can be paid online now (null when nothing, or online payment is off). */
  online: HallOnlinePayment | null;
  /** Received payments (amounts only). */
  payments: HallPaymentLine[];
};

export type NewEnquiry = {
  eventType: EventType;
  startsAt: string;
  guestCount: number;
  packageId: string | null;
  budgetPerPerson: string | null;
  contactName: string;
  contactEmail: string | null;
  requirements: string | null;
};

export const hallApi = {
  info: () => api<HallInfo>("GET", "/api/v1/public/party-hall"),
  availability: (date: string) => api<{ date: string; slots: HallSlot[] }>("GET", `/api/v1/public/party-hall/availability?date=${date}`),
  submit: (e: NewEnquiry) => api<CustomerEnquiry>("POST", "/api/v1/customers/me/party-hall/enquiries", e),
  get: (n: number) => api<CustomerEnquiry>("GET", `/api/v1/customers/me/party-hall/enquiries/${n}`),
  withdraw: (n: number) => api<CustomerEnquiry>("POST", `/api/v1/customers/me/party-hall/enquiries/${n}/withdraw`),
};

/** One shared request for the hall info per page load (the page gate and the form both need it). */
let infoPromise: Promise<HallInfo> | null = null;
export function loadHallInfo(refresh = false): Promise<HallInfo> {
  if (!infoPromise || refresh) infoPromise = hallApi.info().catch((e) => { infoPromise = null; throw e; });
  return infoPromise;
}

export function useHallInfo(): { info: HallInfo | null; error: string | null } {
  const [state, setState] = useState<{ info: HallInfo | null; error: string | null }>({ info: null, error: null });
  useEffect(() => {
    let cancelled = false;
    loadHallInfo().then(
      (info) => { if (!cancelled) setState({ info, error: null }); },
      (e: Error) => { if (!cancelled) setState({ info: null, error: e.message }); },
    );
    return () => { cancelled = true; };
  }, []);
  return state;
}

/** Package price × guests, in rupees (2 decimals). Null when the package has no price. Display only. */
export function estimateFor(pkg: Pick<HallPackage, "pricePerPerson"> | null | undefined, guests: number): string | null {
  if (!pkg?.pricePerPerson || !Number.isInteger(guests) || guests < 1) return null;
  const [r, p = "0"] = pkg.pricePerPerson.split(".");
  const paise = (BigInt(r) * BigInt(100) + BigInt(p.padEnd(2, "0").slice(0, 2))) * BigInt(guests);
  return `${paise / BigInt(100)}.${String(paise % BigInt(100)).padStart(2, "0")}`;
}

/** "25% of the quoted total" / "₹5,000" style description of the advance rule. */
export function advanceText(type: HallInfo["advanceType"], value: string | null, formatInr: (v: string) => string | null): string | null {
  if (!type || !value) return null;
  return type === "PERCENT" ? `${Number(value)}% of the quoted total` : (formatInr(value) ?? null);
}

// ------------------------------------------------------------------ staff

export type HallAction = "NOTE" | "QUOTE" | "HOLD" | "RELEASE_HOLD" | "CONFIRM" | "LOST" | "CANCEL" | "COMPLETE" | "RECORD_PAYMENT";

export type EnquiryRow = {
  enquiryNumber: number;
  status: string;
  stage: "NEW" | "QUOTED" | "CONFIRMED" | "COMPLETED" | "LOST";
  eventType: string;
  contactName: string;
  contactPhone: string;
  eventDate: string;
  startsAt: string | null;
  endsAt: string | null;
  guestCount: number;
  holdExpiresAt: string | null;
  quotedAmount: string | null;
  advanceRequired: string | null;
  advancePaid: string | null;
};

export type HallFilter = "all" | "new" | "quoted" | "confirmed" | "lost";

export type Requirement = { code: string; message: string };

export type EnquiryList = {
  filter: HallFilter;
  open: boolean;
  missing: Requirement[];
  counts: { all: number; fresh: number; quoted: number; confirmed: number; lost: number; confirmedThisMonth: number };
  enquiries: EnquiryRow[];
};

export type PaymentRecord = {
  id: string;
  kind: "ADVANCE" | "BALANCE";
  method: string;
  status: string;
  amount: string;
  reference: string | null;
  receivedAt: string | null;
  recordedBy: string | null;
  note: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  /** Online payments only: part refunded through Razorpay. */
  refundedAmount: string;
  /** Online payments only: the payment in Admin – Payments (refunds happen there). */
  onlinePaymentId: string | null;
};

export type StaffEnquiry = Omit<CustomerEnquiry, "canWithdraw" | "cancellationPolicy" | "online" | "payments"> & {
  stage: EnquiryRow["stage"];
  source: string;
  internalNote: string | null;
  suggestedAdvanceRule: string | null;
  holdHours: number | null;
  cancellationReason: string | null;
  createdAt: string;
  payments: PaymentRecord[];
  conflicts: { enquiryNumber: number; status: string; contactName: string; holdExpiresAt: string | null }[];
  allowedActions: HallAction[];
  /** A customer online payment that may still complete (Checkout open, or being confirmed). */
  onlineInProgress: { kind: "ADVANCE" | "BALANCE"; amount: string; status: "CREATED" | "AUTHORIZED"; startedAt: string; checkoutClosesAt: string | null } | null;
};

export type HallSettings = { description: string | null; minGuests: number | null; maxGuests: number | null; basePrice: string | null; pricePerPerson: string | null };
export type HallRules = { advanceType: "PERCENT" | "FIXED" | null; advanceValue: string | null; minNoticeDays: number | null; holdHours: number | null; cancellationPolicy: string | null };
export type PackageInput = { name: string; description: string | null; inclusions: string | null; pricePerPerson: string | null; minGuests: number | null; active: boolean; sortOrder: number };

export type HallSetup = {
  open: boolean;
  missing: Requirement[];
  hallName: string;
  hall: HallSettings;
  rules: HallRules;
  hours: WeeklySlot[];
  packages: HallPackage[];
  canEdit: boolean;
};

export const PAYMENT_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "UPI_MANUAL", label: "UPI (manual)" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "CARD_AT_COUNTER", label: "Card at counter" },
] as const;

const A = "/api/v1/admin/party-hall";
export const staffHallApi = {
  list: (status: HallFilter) => api<EnquiryList>("GET", `${A}/enquiries?status=${status}`),
  get: (n: number) => api<StaffEnquiry>("GET", `${A}/enquiries/${n}`),
  note: (n: number, note: string) => api<StaffEnquiry>("PUT", `${A}/enquiries/${n}/note`, { note }),
  quote: (n: number, quotedAmount: string, advanceRequiredAmount: string, note: string | null) =>
    api<StaffEnquiry>("POST", `${A}/enquiries/${n}/quote`, { quotedAmount, advanceRequiredAmount, note }),
  hold: (n: number) => api<StaffEnquiry>("POST", `${A}/enquiries/${n}/hold`),
  releaseHold: (n: number) => api<StaffEnquiry>("POST", `${A}/enquiries/${n}/release-hold`),
  confirm: (n: number) => api<StaffEnquiry>("POST", `${A}/enquiries/${n}/confirm`),
  lost: (n: number, reason: string) => api<StaffEnquiry>("POST", `${A}/enquiries/${n}/lost`, { reason }),
  cancel: (n: number, reason: string) => api<StaffEnquiry>("POST", `${A}/enquiries/${n}/cancel`, { reason }),
  complete: (n: number) => api<StaffEnquiry>("POST", `${A}/enquiries/${n}/complete`),
  recordPayment: (n: number, p: { kind: string; method: string; amount: string; reference: string | null; note: string | null }) =>
    api<StaffEnquiry>("POST", `${A}/enquiries/${n}/payments`, p),
  voidPayment: (n: number, id: string, reason: string) => api<StaffEnquiry>("POST", `${A}/enquiries/${n}/payments/${id}/void`, { reason }),
  setup: () => api<HallSetup>("GET", `${A}/setup`),
  saveHall: (h: HallSettings) => api<HallSetup>("PUT", `${A}/setup/hall`, h),
  saveRules: (r: HallRules) => api<HallSetup>("PUT", `${A}/setup/rules`, r),
  saveSlots: (windows: WeeklySlot[]) => api<HallSetup>("PUT", `${A}/setup/slots`, { windows }),
  addPackage: (p: PackageInput) => api<HallSetup>("POST", `${A}/setup/packages`, p),
  updatePackage: (id: string, p: PackageInput) => api<HallSetup>("PUT", `${A}/setup/packages/${id}`, p),
};

/** Suggested advance from the configured rule ("PERCENT:25.00" / "FIXED:5000.00") on a total; null without a rule. */
export function suggestedAdvance(rule: string | null, total: string): string | null {
  if (!rule || !/^\d+(\.\d{1,2})?$/.test(total)) return null;
  const [type, value] = rule.split(":");
  const toPaise = (s: string) => { const [r, p = "0"] = s.split("."); return BigInt(r) * BigInt(100) + BigInt(p.padEnd(2, "0").slice(0, 2)); };
  const t = toPaise(total);
  let a = type === "PERCENT" ? (t * toPaise(value) + BigInt(5000)) / BigInt(10000) : toPaise(value);
  if (a > t) a = t;
  return `${a / BigInt(100)}.${String(a % BigInt(100)).padStart(2, "0")}`;
}

/** WhatsApp click-to-chat link (sent by a person; nothing is sent automatically). */
export function waLink(e164: string, text: string): string {
  return `https://wa.me/${e164.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}
