import type { BadgeTone } from "@/components/ui/Badge";

/**
 * Display labels and tones for every status the API returns (enums from the Phase 2 schema).
 * Labels follow the approved admin designs ("New", "Preparing", "Ready", "Picked up", "Approval"…).
 */
type StatusInfo = { label: string; tone: BadgeTone };

export const ORDER_STATUS: Record<string, StatusInfo> = {
  PENDING_PAYMENT: { label: "Awaiting payment", tone: "neutral" },
  PLACED: { label: "New", tone: "warning" },
  ACCEPTED: { label: "Accepted", tone: "info" },
  PREPARING: { label: "Preparing", tone: "info" },
  READY: { label: "Ready", tone: "success" },
  COMPLETED: { label: "Picked up", tone: "green" },
  REJECTED: { label: "Rejected", tone: "error" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const PAYMENT_STATUS: Record<string, StatusInfo> = {
  UNPAID: { label: "Unpaid", tone: "neutral" },
  AUTHORIZED: { label: "Authorised", tone: "info" },
  PAID: { label: "Paid", tone: "success" },
  PARTIALLY_REFUNDED: { label: "Part refunded", tone: "warning" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
  FAILED: { label: "Payment failed", tone: "error" },
};

export const TABLE_BOOKING_STATUS: Record<string, StatusInfo> = {
  PENDING_APPROVAL: { label: "Approval", tone: "warning" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  SEATED: { label: "Seated", tone: "info" },
  COMPLETED: { label: "Completed", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  DECLINED: { label: "Declined", tone: "error" },
  NO_SHOW: { label: "No-show", tone: "error" },
};

export const PARTY_HALL_STATUS: Record<string, StatusInfo> = {
  REQUESTED: { label: "New", tone: "warning" },
  QUOTED: { label: "Quotation sent", tone: "info" },
  APPROVED: { label: "Date held", tone: "warning" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  COMPLETED: { label: "Completed", tone: "green" },
  REJECTED: { label: "Lost", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  EXPIRED: { label: "Lost", tone: "neutral" },
};

/** Payment attempts (Admin – Payments). */
export const ONLINE_PAYMENT_STATUS: Record<string, StatusInfo> = {
  CREATED: { label: "Awaiting payment", tone: "neutral" },
  AUTHORIZED: { label: "Authorised", tone: "info" },
  CAPTURED: { label: "Received", tone: "success" },
  FAILED: { label: "Failed", tone: "error" },
  CANCELLED: { label: "Closed", tone: "neutral" },
  PARTIALLY_REFUNDED: { label: "Part refunded", tone: "warning" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
};

export const STATUS_MAPS = {
  paymentAttempt: ONLINE_PAYMENT_STATUS,
  order: ORDER_STATUS,
  payment: PAYMENT_STATUS,
  tableBooking: TABLE_BOOKING_STATUS,
  partyHall: PARTY_HALL_STATUS,
} as const;

export type StatusKind = keyof typeof STATUS_MAPS;

/*
 * Customer wording (Phase 9.5 Step 3). Customers never see the staff pipeline words ("New",
 * "Approval", "Quote sent", "Lost"). One map per kind, used by every customer screen (order
 * tracking, account lists, booking and enquiry pages), so a status reads the same everywhere.
 * The API values and their meaning are unchanged. "Preparing" is amber on the customer side
 * (approved Order Tracking design) and blue in the admin.
 */
export const CUSTOMER_ORDER_STATUS: Record<string, StatusInfo> = {
  PENDING_PAYMENT: { label: "Awaiting payment", tone: "warning" },
  PLACED: { label: "Placed", tone: "info" },
  ACCEPTED: { label: "Accepted", tone: "info" },
  PREPARING: { label: "Preparing", tone: "warning" },
  READY: { label: "Ready for pickup", tone: "success" },
  COMPLETED: { label: "Picked up", tone: "green" },
  REJECTED: { label: "Declined", tone: "error" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const CUSTOMER_TABLE_BOOKING_STATUS: Record<string, StatusInfo> = {
  PENDING_APPROVAL: { label: "Pending review", tone: "warning" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  SEATED: { label: "Seated", tone: "info" },
  COMPLETED: { label: "Completed", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  DECLINED: { label: "Declined", tone: "error" },
  NO_SHOW: { label: "Not attended", tone: "neutral" },
};

export const CUSTOMER_PARTY_HALL_STATUS: Record<string, StatusInfo> = {
  REQUESTED: { label: "Enquiry received", tone: "info" },
  QUOTED: { label: "Quotation sent", tone: "warning" },
  APPROVED: { label: "Date held", tone: "warning" },
  CONFIRMED: { label: "Confirmed", tone: "success" },
  COMPLETED: { label: "Completed", tone: "neutral" },
  REJECTED: { label: "Closed", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  EXPIRED: { label: "Closed", tone: "neutral" },
};

const CUSTOMER_MAPS: Partial<Record<StatusKind, Record<string, StatusInfo>>> = {
  order: CUSTOMER_ORDER_STATUS,
  tableBooking: CUSTOMER_TABLE_BOOKING_STATUS,
  partyHall: CUSTOMER_PARTY_HALL_STATUS,
};

export function statusInfo(kind: StatusKind, status: string, audience: "admin" | "customer" = "admin"): StatusInfo {
  const customer = audience === "customer" ? CUSTOMER_MAPS[kind]?.[status] : undefined;
  return customer ?? STATUS_MAPS[kind][status] ?? { label: status.replaceAll("_", " ").toLowerCase(), tone: "neutral" };
}
