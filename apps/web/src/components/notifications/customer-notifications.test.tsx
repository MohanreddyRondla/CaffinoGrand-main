import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationsView from "@/app/account/notifications/NotificationsView";
import { NotificationPreferencesCard } from "@/app/account/settings/NotificationPreferencesCard";
import { CustomerNotificationSettings } from "@/app/admin/settings/CustomerNotificationSettings";
import { AccountProvider } from "@/components/account/AccountContext";
import { ToastProvider } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import {
  adminCustomerNotificationApi, customerNotificationApi, notificationStore, POLL_MS, relativeTime,
  type CustomerNotification, type CustomerNotificationAdminView, type CustomerPreferences,
} from "@/lib/customer-notifications";
import { CustomerNotificationBell } from "./CustomerNotificationBell";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const WAIT = { timeout: 10_000 };
const n = (id: string, over: Partial<CustomerNotification> = {}): CustomerNotification => ({
  id, topic: "ORDERS", type: "order.accepted", title: `Order #${id} accepted`, body: "Good news! The restaurant has accepted your order.",
  link: `/orders/${id}`, createdAt: new Date(Date.now() - 5 * 60_000).toISOString(), readAt: null, ...over,
});
const page = (notifications: CustomerNotification[], unread = notifications.filter((x) => !x.readAt).length, total = notifications.length) =>
  ({ notifications, unread, page: 0, size: 20, totalPages: 1, total });

const wrap = (ui: ReactNode) => render(
  <ToastProvider>
    <AccountProvider initial={{ id: "p1", phone: "+919000000001", fullName: "Test Customer", email: null, vehicleNumber: null, vehicleDescription: null, memberSince: "2026-01-15T10:00:00Z" }}>{ui}</AccountProvider>
  </ToastProvider>,
);

beforeEach(() => {
  notificationStore.reset();
  vi.spyOn(customerNotificationApi, "unreadCount").mockResolvedValue({ unread: 2 });
  vi.spyOn(customerNotificationApi, "list").mockResolvedValue(page([n("128"), n("127", { readAt: "2026-11-17T08:00:00Z", title: "Order #127 is ready" })], 1));
  vi.spyOn(customerNotificationApi, "markRead").mockResolvedValue({ unread: 0 });
  vi.spyOn(customerNotificationApi, "markAllRead").mockResolvedValue({ unread: 0 });
  vi.spyOn(customerNotificationApi, "remove").mockResolvedValue({ unread: 1 });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("relative time", () => {
  const now = new Date(2026, 10, 17, 15, 0, 0).getTime();
  it("counts minutes and hours today, then names yesterday, then gives the date", () => {
    expect(relativeTime(new Date(now - 20_000).toISOString(), now)).toBe("Just now");
    expect(relativeTime(new Date(now - 5 * 60_000).toISOString(), now)).toBe("5 min ago");
    expect(relativeTime(new Date(now - 60 * 60_000).toISOString(), now)).toBe("1 hour ago");
    expect(relativeTime(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe("3 hours ago");
    expect(relativeTime(new Date(2026, 10, 16, 19, 30).toISOString(), now)).toMatch(/^Yesterday, 7:30/);
    expect(relativeTime(new Date(2026, 10, 2, 9, 5).toISOString(), now)).toMatch(/^2 Nov, 9:05/);
  });
});

describe("notification bell", () => {
  it("shows the unread count and opens a panel with the latest notifications", async () => {
    wrap(<CustomerNotificationBell />);
    const bell = await screen.findByRole("button", { name: "Notifications, 2 unread" }, WAIT);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(customerNotificationApi.list).not.toHaveBeenCalled(); // nothing is loaded until the panel is opened
    await userEvent.click(bell);
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    expect(bell).toHaveAttribute("aria-expanded", "true");
    const first = await within(panel).findByRole("link", { name: "Order #128 accepted" }, WAIT);
    expect(first).toHaveAttribute("href", "/orders/128");
    expect(within(panel).getByText("New")).toBeInTheDocument(); // only the unread one is marked
    expect(within(panel).getByRole("link", { name: /View all notifications/ })).toHaveAttribute("href", "/account/notifications");
    expect(within(panel).getAllByRole("img", { name: "Order update" })).toHaveLength(2);
  });

  it("filters to unread, marks one read when opened, marks all read and clears one", async () => {
    wrap(<CustomerNotificationBell />);
    await userEvent.click(await screen.findByRole("button", { name: /Notifications, 2 unread/ }, WAIT));
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    await within(panel).findByRole("link", { name: "Order #128 accepted" }, WAIT);

    await userEvent.click(within(panel).getByRole("button", { name: "Unread" }));
    await waitFor(() => expect(customerNotificationApi.list).toHaveBeenLastCalledWith({ filter: "UNREAD", page: 0, size: 6 }));
    await userEvent.click(within(panel).getByRole("button", { name: "All" }));
    await within(panel).findByRole("link", { name: "Order #127 is ready" }, WAIT);

    await userEvent.click(within(panel).getByRole("button", { name: "Clear notification: Order #127 is ready" }));
    await waitFor(() => expect(customerNotificationApi.remove).toHaveBeenCalledWith("127"));
    await waitFor(() => expect(within(panel).queryByRole("link", { name: "Order #127 is ready" })).toBeNull());
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument(); // the badge follows the server's count

    await userEvent.click(within(panel).getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(customerNotificationApi.markAllRead).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Notifications, 0 unread" }, WAIT)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Mark all as read" })).toBeDisabled();
  });

  it("opening a notification marks it read and closes the panel; Escape closes it too", async () => {
    wrap(<CustomerNotificationBell />);
    const bell = await screen.findByRole("button", { name: /Notifications, 2 unread/ }, WAIT);
    await userEvent.click(bell);
    await userEvent.click(await screen.findByRole("link", { name: "Order #128 accepted" }, WAIT));
    await waitFor(() => expect(customerNotificationApi.markRead).toHaveBeenCalledWith("128"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(bell);
    expect(screen.getByRole("dialog", { name: "Notifications" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(bell).toHaveFocus();
  });

  it("has an empty state, and says so when notifications cannot be loaded", async () => {
    vi.mocked(customerNotificationApi.unreadCount).mockResolvedValue({ unread: 0 });
    vi.mocked(customerNotificationApi.list).mockResolvedValue(page([]));
    wrap(<CustomerNotificationBell />);
    await userEvent.click(await screen.findByRole("button", { name: "Notifications, 0 unread" }, WAIT));
    expect(await screen.findByText("No notifications yet", {}, WAIT)).toBeInTheDocument();
    vi.mocked(customerNotificationApi.list).mockRejectedValue(new ApiError(500, "ERROR", "Notifications could not be loaded right now."));
    await userEvent.click(screen.getByRole("button", { name: "Unread" }));
    expect(await screen.findByText("Notifications could not be loaded right now.", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("updates the badge without a refresh and rings only when something new arrives", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    wrap(<CustomerNotificationBell />);
    const bell = await screen.findByRole("button", { name: "Notifications, 2 unread" }, WAIT);
    expect(bell.querySelector(".bell-ring")).toBeNull(); // the first count is not an arrival
    vi.mocked(customerNotificationApi.unreadCount).mockResolvedValue({ unread: 3 });
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS + 50); });
    expect(await screen.findByRole("button", { name: "Notifications, 3 unread" }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notifications, 3 unread/ }).querySelector(".bell-ring")).not.toBeNull();
    // A lower count (read on another device) updates the badge too, without ringing again.
    const rings = notificationStore.get().arrivals;
    vi.mocked(customerNotificationApi.unreadCount).mockResolvedValue({ unread: 1 });
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS + 50); });
    expect(await screen.findByRole("button", { name: "Notifications, 1 unread" }, WAIT)).toBeInTheDocument();
    expect(notificationStore.get().arrivals).toBe(rings);
  });

  it("stops checking when it is removed from the page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = wrap(<CustomerNotificationBell />);
    await screen.findByRole("button", { name: "Notifications, 2 unread" }, WAIT);
    const calls = vi.mocked(customerNotificationApi.unreadCount).mock.calls.length;
    view.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS * 3); });
    expect(vi.mocked(customerNotificationApi.unreadCount).mock.calls.length).toBe(calls);
  });
});

describe("My Account → Notifications", () => {
  it("lists the history with filters, read state, clearing and more on request", async () => {
    vi.mocked(customerNotificationApi.list).mockImplementation(async (q = {}) => {
      if (q.page === 1) return { ...page([n("120", { title: "Booking #120 confirmed", topic: "TABLE_BOOKINGS", link: "/bookings/120" })], 2, 3), page: 1 };
      if (q.filter === "OFFERS") return page([]);
      return page([n("128"), n("127", { readAt: "2026-11-17T08:00:00Z", title: "Order #127 is ready" })], 2, 3);
    });
    wrap(<NotificationsView />);
    expect(await screen.findByRole("link", { name: "Order #128 accepted" }, WAIT)).toHaveAttribute("href", "/orders/128");
    expect(screen.getByRole("heading", { name: "Notifications" })).toBeInTheDocument();
    expect(await screen.findByText("2 unread", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText("Showing 2 of 3")).toBeInTheDocument();
    const filters = within(screen.getByRole("group", { name: "Filter notifications" }));
    for (const name of ["All", "Unread", "Order updates", "Booking updates", "Offers"]) expect(filters.getByRole("button", { name })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByRole("link", { name: "Booking #120 confirmed" }, WAIT)).toHaveAttribute("href", "/bookings/120");
    expect(screen.getByRole("img", { name: "Table booking update" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Clear notification: Order #128 accepted" }));
    await waitFor(() => expect(customerNotificationApi.remove).toHaveBeenCalledWith("128"));
    expect(await screen.findByText("Notification cleared.", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Order #128 accepted" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByText("All notifications marked as read.", {}, WAIT)).toBeInTheDocument();

    await userEvent.click(filters.getByRole("button", { name: "Offers" }));
    expect(await screen.findByText("No offers", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Notification settings" })).toHaveAttribute("href", "/account/settings");
    expect(customerNotificationApi.list).toHaveBeenLastCalledWith({ filter: "OFFERS", page: 0, size: 15 });
  });
});

describe("development double mount", () => {
  // React runs effects twice on mount in development. The first load must not be lost to the cleanup.
  it("the Notifications page still loads its list", async () => {
    wrap(<StrictMode><NotificationsView /></StrictMode>);
    expect(await screen.findByRole("link", { name: "Order #128 accepted" }, WAIT)).toBeInTheDocument();
    expect(document.querySelector("[aria-busy=true]")).toBeNull();
  });
});

describe("My Account → Settings → notification preferences", () => {
  const prefs = (over: Partial<CustomerPreferences> = {}): CustomerPreferences => ({
    channels: { inApp: true, email: false, sms: false, push: false },
    preferences: [
      ...(["ORDER_CONFIRMATION", "ORDER_PREPARATION", "ORDER_READY", "ORDER_CANCELLATION_REFUND"] as const).map((key) => ({ key, topic: "ORDERS" as const, enabled: true, promotional: false, sent: true, paused: false })),
      ...(["BOOKING_CONFIRMATION", "BOOKING_REMINDERS", "BOOKING_CHANGES"] as const).map((key) => ({ key, topic: "TABLE_BOOKINGS" as const, enabled: true, promotional: false, sent: key !== "BOOKING_REMINDERS", paused: false })),
      ...(["HALL_ENQUIRY", "HALL_QUOTATION", "HALL_CONFIRMATION"] as const).map((key) => ({ key, topic: "PARTY_HALL" as const, enabled: true, promotional: false, sent: true, paused: true })),
      ...(["OFFERS", "NEW_DISHES", "SEASONAL", "ANNOUNCEMENTS"] as const).map((key) => ({ key, topic: "OFFERS" as const, enabled: false, promotional: true, sent: true, paused: false })),
    ],
    ...over,
  });

  it("shows updates on and promotions off, saves only what changed, and is honest about channels", async () => {
    vi.spyOn(customerNotificationApi, "preferences").mockResolvedValue(prefs());
    const save = vi.spyOn(customerNotificationApi, "savePreferences").mockResolvedValue(prefs());
    wrap(<NotificationPreferencesCard />);
    expect(await screen.findByRole("switch", { name: "Order confirmation" }, WAIT)).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Special offers" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("switch", { name: "New dishes" })).toHaveAttribute("aria-checked", "false");
    // A kind that is not sent yet cannot be switched, and says so.
    expect(screen.getByRole("switch", { name: "Booking reminders" })).toBeDisabled();
    expect(within(screen.getByRole("region", { name: "Booking updates" })).getByText("Not available yet")).toBeInTheDocument();
    // A topic the restaurant paused says so.
    expect(within(screen.getByRole("region", { name: "Party hall" })).getByText("Paused by the restaurant")).toBeInTheDocument();
    // Only in-app is on; email, SMS and push are shown as not available.
    const channels = within(screen.getByRole("region", { name: "Where you receive them" }));
    expect(channels.getAllByText("On")).toHaveLength(1);
    expect(channels.getAllByText("Not available")).toHaveLength(3);

    const button = screen.getByRole("button", { name: "Save notification settings" });
    expect(button).toBeDisabled();
    await userEvent.click(screen.getByRole("switch", { name: "Special offers" }));
    await userEvent.click(screen.getByRole("switch", { name: "Preparation updates" }));
    await userEvent.click(screen.getByRole("switch", { name: "Order confirmation" }));
    await userEvent.click(screen.getByRole("switch", { name: "Order confirmation" })); // back to what it was: not a change
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();
    await userEvent.click(button);
    await waitFor(() => expect(save).toHaveBeenCalledWith([{ key: "OFFERS", enabled: true }, { key: "ORDER_PREPARATION", enabled: false }]));
    expect(await screen.findByText("Notification settings saved.", {}, WAIT)).toBeInTheDocument();
  });

  it("offers a retry when the preferences cannot be loaded", async () => {
    const load = vi.spyOn(customerNotificationApi, "preferences").mockRejectedValueOnce(new ApiError(500, "ERROR", "Please try again.")).mockResolvedValue(prefs());
    wrap(<NotificationPreferencesCard />);
    expect(await screen.findByText("Notification preferences could not be loaded", {}, WAIT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("switch", { name: "Order confirmation" }, WAIT)).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("Admin → Settings → customer notifications", () => {
  const admin = (over: Partial<CustomerNotificationAdminView> = {}): CustomerNotificationAdminView => ({
    topics: [{ topic: "ORDERS", enabled: true }, { topic: "TABLE_BOOKINGS", enabled: true }, { topic: "PARTY_HALL", enabled: true }, { topic: "OFFERS", enabled: true }],
    channels: { inApp: true, email: false, sms: false, push: false },
    audiences: [{ kind: "OFFERS", optedIn: 3 }, { kind: "NEW_DISHES", optedIn: 0 }, { kind: "SEASONAL", optedIn: 0 }, { kind: "ANNOUNCEMENTS", optedIn: 1 }],
    announcements: [],
    ...over,
  });

  it("switches a kind off with an explicit save and shows which channels can deliver", async () => {
    vi.spyOn(adminCustomerNotificationApi, "view").mockResolvedValue(admin());
    const save = vi.spyOn(adminCustomerNotificationApi, "saveTopics").mockResolvedValue(admin({ topics: admin().topics.map((t) => (t.topic === "PARTY_HALL" ? { ...t, enabled: false } : t)) }));
    wrap(<CustomerNotificationSettings canEdit />);
    const card = within(await screen.findByRole("region", { name: "Customer notifications" }, WAIT));
    expect(await card.findByRole("switch", { name: "Order updates" }, WAIT)).toHaveAttribute("aria-checked", "true");
    expect(card.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(card.getAllByText("Available")).toHaveLength(1);
    expect(card.getAllByText("Unavailable")).toHaveLength(3);
    expect(card.queryByRole("textbox")).toBeNull(); // no provider key can be entered here
    await userEvent.click(card.getByRole("switch", { name: "Party hall updates" }));
    await userEvent.click(card.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith([{ topic: "PARTY_HALL", enabled: false }]));
    expect(await screen.findByText("Customer notification settings saved.", {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(card.getByRole("switch", { name: "Party hall updates" })).toHaveAttribute("aria-checked", "false"));
  });

  it("sends an announcement only after validation and a confirmation that names the audience", async () => {
    vi.spyOn(adminCustomerNotificationApi, "view").mockResolvedValue(admin());
    const announce = vi.spyOn(adminCustomerNotificationApi, "announce").mockResolvedValue(admin({
      announcements: [{ id: "a1", kind: "OFFERS", title: "Weekend special", body: "A test offer.", link: "/menu", recipients: 3, sentAt: "2026-11-17T09:30:00Z" }],
    }));
    wrap(<CustomerNotificationSettings canEdit />);
    const card = within(await screen.findByRole("region", { name: "Send an offer or announcement" }, WAIT));
    expect(card.getByText('3 customers have opted in to "Special offer".')).toBeInTheDocument();
    expect(card.getByText("Nothing has been sent yet.")).toBeInTheDocument();

    await userEvent.click(card.getByRole("button", { name: "Review and send" }));
    expect(card.getByText("Enter a title")).toBeInTheDocument();
    expect(card.getByText("Enter the message")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.type(card.getByLabelText(/^Title/), "Weekend special");
    await userEvent.type(card.getByLabelText(/^Message/), "A test offer.");
    await userEvent.type(card.getByLabelText(/^Page to open/), "https://example.com");
    await userEvent.click(card.getByRole("button", { name: "Review and send" }));
    expect(card.getByText("Use a page on this website, starting with /, for example /menu")).toBeInTheDocument();
    await userEvent.clear(card.getByLabelText(/^Page to open/));
    await userEvent.type(card.getByLabelText(/^Page to open/), "/menu");
    await userEvent.click(card.getByRole("button", { name: "Review and send" }));

    const dialog = within(screen.getByRole("dialog", { name: "Send to 3 customers?" }));
    expect(announce).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Send now" }));
    await waitFor(() => expect(announce).toHaveBeenCalledWith({ kind: "OFFERS", title: "Weekend special", message: "A test offer.", link: "/menu" }));
    expect(await screen.findByText("Sent to 3 customers.", {}, WAIT)).toBeInTheDocument();
    expect(await card.findByText("Weekend special", {}, WAIT)).toBeInTheDocument();
  });

  it("cannot send to nobody, while offers are off, or as a Manager", async () => {
    vi.spyOn(adminCustomerNotificationApi, "view").mockResolvedValue(admin({ audiences: admin().audiences.map((a) => ({ ...a, optedIn: 0 })) }));
    const first = wrap(<CustomerNotificationSettings canEdit />);
    const card = within(await screen.findByRole("region", { name: "Send an offer or announcement" }, WAIT));
    expect(card.getByRole("button", { name: "Review and send" })).toBeDisabled();
    expect(card.getByText(/No customer has opted in to "Special offer" yet/)).toBeInTheDocument();
    first.unmount();

    vi.mocked(adminCustomerNotificationApi.view).mockResolvedValue(admin({ topics: admin().topics.map((t) => (t.topic === "OFFERS" ? { ...t, enabled: false } : t)) }));
    const second = wrap(<CustomerNotificationSettings canEdit />);
    const off = within(await screen.findByRole("region", { name: "Send an offer or announcement" }, WAIT));
    expect(off.getByText(/Offers and announcements are switched off/)).toBeInTheDocument();
    expect(off.getByRole("button", { name: "Review and send" })).toBeDisabled();
    second.unmount();

    vi.mocked(adminCustomerNotificationApi.view).mockResolvedValue(admin());
    wrap(<CustomerNotificationSettings canEdit={false} />);
    const readOnly = within(await screen.findByRole("region", { name: "Customer notifications" }, WAIT));
    expect(await readOnly.findByRole("switch", { name: "Order updates" }, WAIT)).toBeDisabled();
    expect(readOnly.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Review and send" })).toBeNull();
  });
});
