import type { StaffProfile } from "@/lib/auth";

/**
 * Preview fixtures for the developer pages. Permissions mirror the API seed (migration V9) so the
 * preview shows exactly what each role sees. Labels use the designs' bracketed placeholders; there
 * is no real or invented business data here.
 */
const KITCHEN = ["orders.view", "orders.accept", "orders.prepare", "orders.hand_over"];
const MANAGER = [
  "dashboard.view", ...KITCHEN, "orders.reject", "orders.pause", "orders.collect_payment",
  "payments.view", "payments.refund", "menu.view", "menu.manage", "menu.toggle_availability",
  "table_bookings.view", "table_bookings.manage", "tables.manage",
  "party_hall.view", "party_hall.manage", "party_hall.record_payment",
  "customers.view", "reports.view", "coupons.manage", "reviews.moderate", "settings.view", "staff.view",
];
const OWNER = [...MANAGER, "customers.export", "settings.manage", "staff.manage", "audit.view"];

export const PREVIEW_STAFF: Record<"owner" | "manager" | "kitchen", StaffProfile> = {
  owner: { id: "preview-owner", email: "owner@example.test", displayName: "[Owner name]", roles: ["OWNER"], permissions: OWNER },
  manager: { id: "preview-manager", email: "manager@example.test", displayName: "[Manager name]", roles: ["MANAGER"], permissions: MANAGER },
  kitchen: { id: "preview-kitchen", email: "kitchen@example.test", displayName: "[Kitchen staff]", roles: ["KITCHEN_STAFF"], permissions: KITCHEN },
};

export type PreviewOrder = { id: string; number: string; customer: string; items: string; pickup: string; time: string; status: string };

export const PREVIEW_ORDERS: PreviewOrder[] = [
  { id: "1", number: "#[ID 1]", customer: "[Customer name]", items: "[n]", pickup: "Self pickup", time: "[Time]", status: "PLACED" },
  { id: "2", number: "#[ID 2]", customer: "[Customer name]", items: "[n]", pickup: "Drive-in", time: "[Time]", status: "PREPARING" },
  { id: "3", number: "#[ID 3]", customer: "[Customer name]", items: "[n]", pickup: "Self pickup", time: "[Time]", status: "READY" },
  { id: "4", number: "#[ID 4]", customer: "[Customer name]", items: "[n]", pickup: "Drive-in", time: "[Time]", status: "PREPARING" },
  { id: "5", number: "#[ID 5]", customer: "[Customer name]", items: "[n]", pickup: "Self pickup", time: "[Time]", status: "PLACED" },
];
