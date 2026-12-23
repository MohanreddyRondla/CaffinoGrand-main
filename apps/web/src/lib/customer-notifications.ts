import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api";

/**
 * Customer notifications. They are stored on the server, one row per customer and event, created only from
 * real events (an order accepted, a booking confirmed, a quotation shared…) or from a message the Owner sends
 * to customers who opted in. The browser only ever sees the signed-in customer's own notifications, and
 * cannot create one.
 */

export type CustomerTopic = "ORDERS" | "TABLE_BOOKINGS" | "PARTY_HALL" | "OFFERS";

export type CustomerNotification = {
  id: string;
  topic: CustomerTopic;
  /** Event name, e.g. "order.accepted". */
  type: string;
  title: string;
  body: string;
  /** The order, booking, enquiry or page to open; null when there is nothing to open. */
  link: string | null;
  createdAt: string;
  readAt: string | null;
};

export type CustomerNotificationPage = { notifications: CustomerNotification[]; unread: number; page: number; size: number; totalPages: number; total: number };

export type PreferenceKey =
  | "ORDER_CONFIRMATION" | "ORDER_PREPARATION" | "ORDER_READY" | "ORDER_CANCELLATION_REFUND"
  | "BOOKING_CONFIRMATION" | "BOOKING_REMINDERS" | "BOOKING_CHANGES"
  | "HALL_ENQUIRY" | "HALL_QUOTATION" | "HALL_CONFIRMATION"
  | "OFFERS" | "NEW_DISHES" | "SEASONAL" | "ANNOUNCEMENTS";

export type CustomerPreference = {
  key: PreferenceKey;
  topic: CustomerTopic;
  enabled: boolean;
  /** Promotional kinds are off until the customer switches them on (that switch is the consent). */
  promotional: boolean;
  /** False for a kind the restaurant does not send yet. */
  sent: boolean;
  /** True when the restaurant has switched this whole topic off. */
  paused: boolean;
};

/** Which channels can deliver right now. Only in-app is configured; nothing is sent through the others. */
export type CustomerChannels = { inApp: boolean; email: boolean; sms: boolean; push: boolean };
export type CustomerPreferences = { preferences: CustomerPreference[]; channels: CustomerChannels };

/** Filter of the notification list: everything, or one kind ("BOOKINGS" covers table bookings and the party hall). */
export type NotificationFilter = "ALL" | "UNREAD" | "ORDERS" | "BOOKINGS" | "OFFERS";

const BASE = "/api/v1/customers/me/notifications";

export const customerNotificationApi = {
  list: (q: { filter?: NotificationFilter; page?: number; size?: number } = {}) => {
    const params = new URLSearchParams({ page: String(q.page ?? 0), size: String(q.size ?? 20) });
    if (q.filter === "UNREAD") params.set("unreadOnly", "true");
    else if (q.filter && q.filter !== "ALL") params.set("filter", q.filter);
    return api<CustomerNotificationPage>("GET", `${BASE}?${params}`);
  },
  unreadCount: () => api<{ unread: number }>("GET", `${BASE}/unread-count`),
  markRead: (id: string) => api<{ unread: number }>("POST", `${BASE}/${id}/read`),
  markAllRead: () => api<{ unread: number }>("POST", `${BASE}/read-all`),
  remove: (id: string) => api<{ unread: number }>("DELETE", `${BASE}/${id}`),
  preferences: () => api<CustomerPreferences>("GET", `${BASE}/preferences`),
  savePreferences: (preferences: { key: PreferenceKey; enabled: boolean }[]) => api<CustomerPreferences>("PUT", `${BASE}/preferences`, { preferences }),
};

// ------------------------------------------------------------------ admin (Settings → Notifications)

export type AnnouncementKind = "OFFERS" | "NEW_DISHES" | "SEASONAL" | "ANNOUNCEMENTS";
export type CustomerNotificationAdminView = {
  topics: { topic: CustomerTopic; enabled: boolean }[];
  channels: CustomerChannels;
  /** How many customers currently accept each kind of promotional message. */
  audiences: { kind: AnnouncementKind; optedIn: number }[];
  announcements: { id: string; kind: AnnouncementKind; title: string; body: string; link: string | null; recipients: number; sentAt: string }[];
};

const ADMIN = "/api/v1/admin/customer-notifications";

export const adminCustomerNotificationApi = {
  view: () => api<CustomerNotificationAdminView>("GET", ADMIN),
  saveTopics: (topics: { topic: CustomerTopic; enabled: boolean }[]) => api<CustomerNotificationAdminView>("PUT", `${ADMIN}/topics`, { topics }),
  announce: (a: { kind: AnnouncementKind; title: string; message: string; link: string }) => api<CustomerNotificationAdminView>("POST", `${ADMIN}/announcements`, a),
};

// ------------------------------------------------------------------ labels

export const TOPIC_LABEL: Record<CustomerTopic, { label: string; description: string }> = {
  ORDERS: { label: "Order updates", description: "Order placed, accepted, being prepared, ready, handed over, cancelled; payments and refunds" },
  TABLE_BOOKINGS: { label: "Table booking updates", description: "Booking requests received, confirmed, declined and cancelled" },
  PARTY_HALL: { label: "Party hall updates", description: "Enquiries received, quotations, date holds, confirmations and cancellations" },
  OFFERS: { label: "Offers and announcements", description: "Messages you write below. They reach only customers who opted in to that kind." },
};

export const KIND_LABEL: Record<AnnouncementKind, string> = {
  OFFERS: "Special offer",
  NEW_DISHES: "New dishes",
  SEASONAL: "Seasonal or festival campaign",
  ANNOUNCEMENTS: "Restaurant announcement",
};

export const PREFERENCE_GROUPS: { topic: CustomerTopic; title: string; note?: string; keys: { key: PreferenceKey; label: string; description: string }[] }[] = [
  {
    topic: "ORDERS", title: "Order updates",
    keys: [
      { key: "ORDER_CONFIRMATION", label: "Order confirmation", description: "Your order is placed, and whether a payment went through" },
      { key: "ORDER_PREPARATION", label: "Preparation updates", description: "The restaurant accepts your order and starts preparing it" },
      { key: "ORDER_READY", label: "Ready for pickup", description: "Your order is ready, and when it has been handed over" },
      { key: "ORDER_CANCELLATION_REFUND", label: "Cancellation and refund updates", description: "An order is cancelled or cannot be accepted; a refund starts or completes" },
    ],
  },
  {
    topic: "TABLE_BOOKINGS", title: "Booking updates",
    keys: [
      { key: "BOOKING_CONFIRMATION", label: "Table booking confirmation", description: "Your request is received, confirmed, or cannot be confirmed" },
      { key: "BOOKING_REMINDERS", label: "Booking reminders", description: "A reminder before your booking" },
      { key: "BOOKING_CHANGES", label: "Booking changes and cancellations", description: "A booking is cancelled" },
    ],
  },
  {
    topic: "PARTY_HALL", title: "Party hall",
    keys: [
      { key: "HALL_ENQUIRY", label: "Enquiry updates", description: "Your enquiry is received, closed, withdrawn or cancelled" },
      { key: "HALL_QUOTATION", label: "Quotation updates", description: "A quotation is shared, and when your date is being held" },
      { key: "HALL_CONFIRMATION", label: "Event confirmations", description: "Your booking is confirmed; payments received" },
    ],
  },
  {
    topic: "OFFERS", title: "Offers and announcements",
    note: "These are off unless you switch them on, and you can switch them off again at any time.",
    keys: [
      { key: "OFFERS", label: "Special offers", description: "Offers from Caffino Grand" },
      { key: "NEW_DISHES", label: "New dishes", description: "When something new is added to the menu" },
      { key: "SEASONAL", label: "Seasonal campaigns", description: "Festival and seasonal specials" },
      { key: "ANNOUNCEMENTS", label: "Restaurant announcements", description: "News and service updates from the restaurant" },
    ],
  },
];

/** "Just now", "5 min ago", "2 hours ago", "Yesterday, 7:30 PM", then the date: in the visitor's own time zone. */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const then = new Date(iso);
  const minutes = Math.floor((now - then.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const time = then.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  if (then.getTime() >= startOfToday.getTime()) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  if (then.getTime() >= startOfToday.getTime() - 86_400_000) return `Yesterday, ${time}`;
  return `${then.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: then.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" })}, ${time}`;
}

// ------------------------------------------------------------------ unread count shared by the bell, the account page and the overview

type Snapshot = { unread: number; /** Goes up each time something new arrived or the list changed elsewhere: lists reload on it. */ revision: number; /** Goes up only when new notifications arrived (the bell rings). */ arrivals: number };
let snapshot: Snapshot = { unread: 0, revision: 0, arrivals: 0 };
const listeners = new Set<() => void>();
const emit = (next: Snapshot) => { snapshot = next; listeners.forEach((l) => l()); };

export const notificationStore = {
  get: () => snapshot,
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  /** After the customer's own action (read, read all, delete): the count changes, nothing "arrived". */
  setUnread: (unread: number) => { if (unread !== snapshot.unread) emit({ ...snapshot, unread }); },
  /** After a poll: a higher count means something new arrived. */
  polled: (unread: number) => {
    if (unread === snapshot.unread) return;
    const arrived = unread > snapshot.unread;
    emit({ unread, revision: snapshot.revision + 1, arrivals: snapshot.arrivals + (arrived ? 1 : 0) });
  },
  /** Lists elsewhere on the page should reload (e.g. the panel changed something the page is showing). */
  changed: () => emit({ ...snapshot, revision: snapshot.revision + 1 }),
  reset: () => emit({ unread: 0, revision: 0, arrivals: 0 }),
};

const SERVER: Snapshot = { unread: 0, revision: 0, arrivals: 0 };
export function useNotificationState(): Snapshot {
  return useSyncExternalStore(notificationStore.subscribe, notificationStore.get, () => SERVER);
}

/** How often the unread count is checked while the page is visible. */
export const POLL_MS = 30_000;

/**
 * Keeps the unread count fresh for a signed-in customer without a page refresh: once on mount, every
 * {@link POLL_MS} while the tab is visible, and straight away when the tab becomes visible again or the
 * connection returns. One request at a time; a failed check is simply retried at the next tick. Everything
 * is cleaned up on unmount and when the customer signs out. (The customer site has no live connection, so
 * this light poll is used instead of adding one.)
 */
export function useNotificationPolling(enabled: boolean) {
  useEffect(() => {
    if (!enabled) { notificationStore.reset(); return; }
    let stopped = false; let busy = false; let first = true;
    const check = async () => {
      if (stopped || busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const { unread } = await customerNotificationApi.unreadCount();
        if (stopped) return;
        // The first answer after loading the page is the starting point, not an arrival.
        if (first) { first = false; notificationStore.setUnread(unread); } else notificationStore.polled(unread);
      } catch { /* offline or signed out: try again at the next tick */ } finally { busy = false; }
    };
    void check();
    const timer = window.setInterval(() => void check(), POLL_MS);
    const wake = () => void check();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => { stopped = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }, [enabled]);
}
