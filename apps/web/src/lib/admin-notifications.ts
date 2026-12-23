import { api } from "@/lib/api";

/**
 * Staff notifications (Phase 10). Notifications are stored on the server, one row per staff member,
 * so they survive a refresh, signing out and a server restart. The browser only ever sees the signed-in
 * staff member's own notifications. Text never contains customer contact details or payment data.
 */

export type NotificationTopic = "ORDERS" | "PAYMENTS" | "TABLE_BOOKINGS" | "PARTY_HALL" | "SYSTEM";

export type StaffNotification = {
  id: string;
  topic: NotificationTopic;
  /** Event name, e.g. "order.placed". */
  type: string;
  title: string;
  body: string;
  /** Admin screen for the order, booking, enquiry or payment; null when there is nothing to open. */
  link: string | null;
  createdAt: string;
  readAt: string | null;
};

export type NotificationPage = { notifications: StaffNotification[]; unread: number; page: number; size: number; totalPages: number; total: number };

export type NotificationPreference = {
  topic: NotificationTopic;
  enabled: boolean;
  /** False when the staff member's role never receives this topic (the switch is then not offered). */
  available: boolean;
};

const BASE = "/api/v1/admin/notifications";

export const adminNotificationApi = {
  list: (q: { unreadOnly?: boolean; page?: number; size?: number } = {}) =>
    api<NotificationPage>("GET", `${BASE}?page=${q.page ?? 0}&size=${q.size ?? 20}${q.unreadOnly ? "&unreadOnly=true" : ""}`),
  unreadCount: () => api<{ unread: number }>("GET", `${BASE}/unread-count`),
  markRead: (id: string) => api<{ unread: number }>("POST", `${BASE}/${id}/read`),
  markAllRead: () => api<{ unread: number }>("POST", `${BASE}/read-all`),
  preferences: () => api<NotificationPreference[]>("GET", `${BASE}/preferences`),
  savePreferences: (preferences: { topic: NotificationTopic; enabled: boolean }[]) =>
    api<NotificationPreference[]>("PUT", `${BASE}/preferences`, { preferences }),
};

export const TOPIC_LABEL: Record<NotificationTopic, { label: string; description: string }> = {
  ORDERS: { label: "Orders", description: "New orders, and orders accepted, ready or handed over" },
  PAYMENTS: { label: "Payments", description: "Payments received or failed, and refunds completed or failed" },
  TABLE_BOOKINGS: { label: "Table bookings", description: "New bookings, bookings awaiting approval, confirmations and cancellations" },
  PARTY_HALL: { label: "Party hall", description: "New enquiries, accepted quotations, advances and confirmations" },
  SYSTEM: { label: "System", description: "Payment reconciliation issues and configuration problems that need the Owner" },
};
