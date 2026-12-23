import { api } from "./api";
import type { OrderPaymentInfo } from "./payments";

/**
 * Ordering API (Phase 6): cart quote, ordering options, checkout, order tracking and the staff
 * orders board. Amounts are decimal strings; the server prices everything and the client never
 * sends a price.
 */

export type CartLineInput = { menuItemId: string; portionId?: string | null; addOnIds?: string[]; quantity: number; note?: string | null };

export type Charges = {
  subtotal: string;
  discountAmount: string;
  /** Null when no GST rate is configured (no tax line is shown). */
  taxRatePercent: string | null;
  taxIncluded: boolean;
  taxAmount: string;
  taxIncludedAmount: string | null;
  packagingConfigured: boolean;
  packagingAmount: string;
  total: string;
  currency: string;
};

export type LineIssue = "ITEM_NOT_FOUND" | "ITEM_UNAVAILABLE" | "OPTION_INVALID" | "OPTION_UNAVAILABLE" | "PORTION_REQUIRED" | "PRICE_ON_REQUEST";

export type QuoteLine = {
  index: number;
  menuItemId: string;
  slug: string | null;
  name: string | null;
  dietType: "VEG" | "NON_VEG" | "EGG" | null;
  imageUrl: string | null;
  portionId: string | null;
  portionName: string | null;
  addOnIds: string[];
  addOnNames: string[];
  quantity: number;
  unitPrice: string | null;
  lineTotal: string | null;
  note: string | null;
  issue: LineIssue | null;
  issueMessage: string | null;
};

export type Quote = {
  lines: QuoteLine[];
  itemCount: number;
  charges: Charges;
  /** name and headline ("10% off, up to ₹150") describe the coupon; discountAmount is what it saves on this cart. */
  coupon: { code: string; description: string | null; discountAmount: string; name?: string | null; headline?: string | null } | null;
  couponError: string | null;
  couponErrorCode: string | null;
  issues: { code: string; message: string; lineIndex: number | null }[];
  checkoutReady: boolean;
};

export type MethodOption = { code: string; label: string; available: boolean; note: string | null };

export type OrderingOptions = {
  acceptingOrders: boolean;
  openNow: boolean;
  closedReason: string | null;
  pickupMethods: MethodOption[];
  paymentMethods: MethodOption[];
  asapMinutes: number | null;
  schedulingAvailable: boolean;
  slots: { start: string; end: string }[];
  minOrderAmount: string | null;
  taxRatePercent: string | null;
  taxIncluded: boolean | null;
  packagingChargeType: string | null;
  packagingChargeValue: string | null;
  currency: string;
};

export type Fulfilment = "SELF_PICKUP" | "DRIVE_IN";

/** A listed coupon as a customer may see it: no notes, limits or usage counts. */
export type CouponOffer = {
  code: string;
  name: string | null;
  description: string | null;
  headline: string;
  minOrderAmount: string | null;
  /** The cart's item subtotal, for progress towards the minimum order. */
  cartSubtotal: string;
  validUntil: string | null;
  pickupMethod: "BOTH" | "SELF_PICKUP" | "DRIVE_IN";
  selectedDishesOnly: boolean;
  eligible: boolean;
  discountAmount: string | null;
  reasonCode: string | null;
  reason: string | null;
};
export type VehicleType = "CAR" | "TWO_WHEELER" | "OTHER";

export type PlaceOrder = {
  lines: CartLineInput[];
  customerName: string;
  email?: string | null;
  fulfilmentType: Fulfilment;
  vehicleType?: VehicleType | null;
  vehicleNumber?: string | null;
  vehicleDescription?: string | null;
  scheduledFor?: string | null;
  paymentMethod: "PAY_AT_PICKUP" | "ONLINE";
  kitchenNote?: string | null;
  couponCode?: string | null;
  expectedTotal: string;
};

export type OrderLine = { name: string; dietType: string; quantity: number; unitPrice: string; lineTotal: string; options: string[]; note: string | null };

export type PickupInfo = {
  method: Fulfilment;
  vehicleType: VehicleType | null;
  vehicleNumber: string | null;
  vehicleDescription: string | null;
  slotStart: string | null;
  slotEnd: string | null;
  customerArrivedAt: string | null;
  handedOverAt: string | null;
  handedOverBy: string | null;
};

export type TimelineStep = { key: string; label: string; state: "DONE" | "CURRENT" | "PENDING" | "SKIPPED"; at: string | null };

export type CustomerOrder = {
  orderNumber: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  fulfilmentType: Fulfilment;
  customerName: string;
  items: OrderLine[];
  charges: Charges;
  couponCode: string | null;
  kitchenNote: string | null;
  placedAt: string | null;
  scheduledFor: string | null;
  estimatedReadyAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  pickup: PickupInfo | null;
  timeline: TimelineStep[];
  /** Shown at the counter; present only while the order can still be collected. */
  handoverCode: string | null;
  canCancel: boolean;
  canNotifyArrival: boolean;
  /** Online payment state (ONLINE orders only). */
  online: OrderPaymentInfo | null;
};

export type BoardCard = {
  orderNumber: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  fulfilmentType: Fulfilment;
  total: string;
  itemCount: number;
  itemsPreview: string[];
  placedAt: string | null;
  scheduledFor: string | null;
  estimatedReadyAt: string | null;
  vehicleNumber: string | null;
  customerArrivedAt: string | null;
  completedAt: string | null;
};

export type StaffAction = "ACCEPT" | "START_PREPARING" | "MARK_READY" | "REJECT" | "COLLECT_PAYMENT" | "HAND_OVER";

export type StaffOrder = Omit<CustomerOrder, "handoverCode" | "canCancel" | "canNotifyArrival" | "online"> & {
  customerPhone: string;
  payments: { method: string; status: string; amount: string; at: string | null; collectedBy: string | null }[];
  allowedActions: StaffAction[];
};

/** A fresh key per checkout attempt: retrying "Place order" can never create a second order. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export const orderingApi = {
  /** fulfilment lets a pickup-specific coupon be checked as soon as the customer has chosen how to collect. */
  quote: (lines: CartLineInput[], couponCode?: string | null, fulfilment?: Fulfilment | null) =>
    api<Quote>("POST", "/api/v1/cart/quote", { lines, couponCode: couponCode || null, fulfilmentType: fulfilment ?? null }),
  /** Coupons the restaurant lists under Available offers, with whether this cart qualifies. */
  offers: (lines: CartLineInput[], fulfilment?: Fulfilment | null) =>
    api<CouponOffer[]>("POST", "/api/v1/cart/offers", { lines, fulfilmentType: fulfilment ?? null }),
  options: (itemIds: string[] = []) =>
    api<OrderingOptions>("GET", `/api/v1/public/ordering${itemIds.length ? `?${itemIds.map((id) => `items=${encodeURIComponent(id)}`).join("&")}` : ""}`),
  savedCart: () => api<{ lines: CartLineInput[] }>("GET", "/api/v1/customers/me/cart"),
  saveCart: (lines: CartLineInput[]) => api<{ lines: CartLineInput[] }>("PUT", "/api/v1/customers/me/cart", { lines }),
  place: (order: PlaceOrder, idempotencyKey: string) =>
    api<CustomerOrder>("POST", "/api/v1/customers/me/orders", order, { headers: { "Idempotency-Key": idempotencyKey } }),
  order: (orderNumber: number) => api<CustomerOrder>("GET", `/api/v1/customers/me/orders/${orderNumber}`),
  cancel: (orderNumber: number, reason?: string) => api<CustomerOrder>("POST", `/api/v1/customers/me/orders/${orderNumber}/cancel`, { reason: reason ?? null }),
  arrived: (orderNumber: number) => api<CustomerOrder>("POST", `/api/v1/customers/me/orders/${orderNumber}/arrived`),
};

export const kitchenApi = {
  board: () => api<{ acceptingOrders: boolean; orders: BoardCard[] }>("GET", "/api/v1/admin/orders"),
  order: (n: number) => api<StaffOrder>("GET", `/api/v1/admin/orders/${n}`),
  accept: (n: number) => api<StaffOrder>("POST", `/api/v1/admin/orders/${n}/accept`),
  startPreparing: (n: number) => api<StaffOrder>("POST", `/api/v1/admin/orders/${n}/start-preparing`),
  ready: (n: number) => api<StaffOrder>("POST", `/api/v1/admin/orders/${n}/ready`),
  reject: (n: number, reason: string) => api<StaffOrder>("POST", `/api/v1/admin/orders/${n}/reject`, { reason }),
  collect: (n: number, amount: string, method: "CASH" | "UPI_AT_COUNTER") =>
    api<StaffOrder>("POST", `/api/v1/admin/orders/${n}/payments/counter`, { amount, method }),
  handover: (n: number, code: string) => api<StaffOrder>("POST", `/api/v1/admin/orders/${n}/handover`, { code }),
  setAccepting: (acceptingOrders: boolean) => api<{ acceptingOrders: boolean }>("PUT", "/api/v1/admin/ordering/status", { acceptingOrders }),
};

export const FULFILMENT_LABEL: Record<string, string> = { SELF_PICKUP: "Self pickup", DRIVE_IN: "Drive-in pickup", DELIVERY: "Delivery" };
export const VEHICLE_LABEL: Record<VehicleType, string> = { CAR: "Car", TWO_WHEELER: "Two-wheeler", OTHER: "Other" };

export function paymentLabel(method: string, status: string): string {
  if (status === "PAID") return method === "ONLINE" ? "Paid online" : "Paid at pickup";
  if (status === "REFUNDED") return "Refunded";
  if (status === "PARTIALLY_REFUNDED") return "Partly refunded";
  if (status === "AUTHORIZED") return "Payment being confirmed";
  if (method === "PAY_AT_PICKUP") return "Pay at pickup";
  if (method === "ONLINE") return status === "FAILED" ? "Online payment failed" : "Online payment pending";
  return method;
}
