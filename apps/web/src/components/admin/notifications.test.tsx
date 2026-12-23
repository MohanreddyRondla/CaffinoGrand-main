import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsBoard } from "@/app/admin/notifications/NotificationsBoard";
import { PREVIEW_STAFF } from "@/app/dev/fixtures";
import { adminNotificationApi, type NotificationPage, type StaffNotification } from "@/lib/admin-notifications";
import { ApiError } from "@/lib/api";
import { useStaffNotificationStream, type NotificationPush } from "@/lib/notification-stream";
import { ToastProvider } from "@/components/ui/Toast";
import { NotificationBell, StaffNotificationsProvider, timeAgo } from "./Notifications";

// Phase 10 notification bell, panel and page. The API and the live channel are mocked: the rule under test is
// that the screen shows what is stored on the server and changes read state there first.

vi.setConfig({ testTimeout: 20_000 });

const LOADED = { timeout: 10_000 };
// The mocked router (src/test/setup.ts) is one shared object, so it can be read outside components.
const mockedRouter = useRouter;
const router = () => mockedRouter() as unknown as { push: ReturnType<typeof vi.fn> };

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const note = (over: Partial<StaffNotification>): StaffNotification => ({
  id: "n1", topic: "ORDERS", type: "order.placed", title: "New order #41", body: "Self pickup · 3 items · ₹540 · Pay at pickup",
  link: "/admin/orders", createdAt: minsAgo(8), readAt: null, ...over,
});
const NOTES = [
  note({}),
  note({ id: "n2", topic: "TABLE_BOOKINGS", type: "table_booking.created", title: "Booking #7 is awaiting approval", body: "5 Dec, 7:30 PM · 4 guests", link: "/admin/bookings", createdAt: minsAgo(70) }),
  note({ id: "n3", topic: "PAYMENTS", type: "payment.captured", title: "Payment received for order #40", body: "₹300 paid online.", link: "/admin/payments", createdAt: minsAgo(200), readAt: minsAgo(100) }),
];
const page = (notifications: StaffNotification[], unread: number, total = notifications.length): NotificationPage =>
  ({ notifications, unread, page: 0, size: 10, totalPages: Math.max(1, Math.ceil(total / 10)), total });

/** Captures what the provider registers on the live channel, so a test can deliver a push or a reconnect. */
const stream: { push?: (p: NotificationPush) => void; connected?: () => void; poll?: () => void } = {};
function captureStream() {
  vi.mocked(useStaffNotificationStream).mockImplementation((onPush, onConnected, onPoll) => {
    stream.push = onPush;
    stream.connected = onConnected;
    stream.poll = onPoll;
  });
}

function renderBell() {
  return render(<ToastProvider><StaffNotificationsProvider><NotificationBell /></StaffNotificationsProvider></ToastProvider>);
}

beforeEach(() => {
  vi.restoreAllMocks();
  router().push.mockClear();
  captureStream();
});

describe("timeAgo", () => {
  it("is relative for a day, then a date", () => {
    const now = Date.parse("2026-11-16T10:00:00Z");
    expect(timeAgo("2026-11-16T09:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-11-16T09:52:00Z", now)).toBe("8 min ago");
    expect(timeAgo("2026-11-16T06:45:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-11-14T06:45:00Z", now)).toBe("14 Nov 2026");
  });
});

describe("Notification bell", () => {
  it("shows the stored unread count and lists the recent notifications with read and unread states", async () => {
    const list = vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page(NOTES, 2));
    const user = userEvent.setup();
    renderBell();
    const bell = await screen.findByRole("button", { name: "Notifications, 2 unread" }, LOADED);
    expect(within(bell).getByLabelText("2 unread notifications")).toHaveTextContent("2");
    expect(list).toHaveBeenCalledWith({ page: 0, size: 10 });

    await user.click(bell);
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    const items = within(panel).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveAttribute("data-unread", "true");
    expect(within(items[0]).getByText("New order #41")).toHaveClass("font-semibold");
    expect(within(items[0]).getByText("Unread:")).toHaveClass("sr-only"); // not by colour alone
    expect(within(items[0]).getByText("Self pickup · 3 items · ₹540 · Pay at pickup")).toBeInTheDocument();
    expect(within(items[0]).getByText("8 min ago")).toBeInTheDocument();
    expect(within(items[0]).getByText(/^Orders/)).toBeInTheDocument();
    expect(items[2]).not.toHaveAttribute("data-unread");
    expect(within(items[2]).queryByRole("button", { name: /Mark as read/ })).toBeNull();
    expect(within(panel).getByText("2 unread")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "View all notifications" })).toHaveAttribute("href", "/admin/notifications");
  });

  it("no badge and an empty state when there is nothing", async () => {
    vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page([], 0));
    const user = userEvent.setup();
    renderBell();
    const bell = screen.getByRole("button", { name: "Notifications" });
    await user.click(bell);
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    expect(await within(panel).findByText("No notifications yet")).toBeInTheDocument();
    expect(within(panel).getByText("No unread notifications")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Mark all as read" })).toBeDisabled();
    expect(within(bell).queryByLabelText(/unread notifications/)).toBeNull();
  });

  it("opening a notification marks it read on the server and goes to the screen it is about", async () => {
    vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page(NOTES, 2));
    const markRead = vi.spyOn(adminNotificationApi, "markRead").mockResolvedValue({ unread: 1 });
    const user = userEvent.setup();
    renderBell();
    await user.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }, LOADED));
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    await user.click(within(panel).getByRole("button", { name: /^Unread:\s*Booking #7 is awaiting approval/ }));
    expect(markRead).toHaveBeenCalledWith("n2");
    await waitFor(() => expect(router().push).toHaveBeenCalledWith("/admin/bookings"));
    expect(await screen.findByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument(); // the server's count
    await waitFor(() => expect(panel).not.toHaveAttribute("open"));
  });

  it("'Mark as read' and 'Mark all as read' update the server first; a failure changes nothing on screen", async () => {
    vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page(NOTES, 2));
    const markRead = vi.spyOn(adminNotificationApi, "markRead").mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "Notification not found"))
      .mockResolvedValue({ unread: 1 });
    const markAll = vi.spyOn(adminNotificationApi, "markAllRead").mockResolvedValue({ unread: 0 });
    const user = userEvent.setup();
    renderBell();
    await user.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }, LOADED));
    const panel = screen.getByRole("dialog", { name: "Notifications" });

    await user.click(within(panel).getByRole("button", { name: "Mark as read: New order #41" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Notification not found");
    expect(within(panel).getAllByRole("listitem")[0]).toHaveAttribute("data-unread", "true");
    expect(router().push).not.toHaveBeenCalled();

    await user.click(within(panel).getByRole("button", { name: "Mark as read: New order #41" }));
    await waitFor(() => expect(within(panel).getAllByRole("listitem")[0]).not.toHaveAttribute("data-unread"));
    expect(markRead).toHaveBeenCalledTimes(2);
    expect(within(panel).getByText("1 unread")).toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(markAll).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(panel).queryAllByRole("button", { name: /^Mark as read:/ })).toHaveLength(0));
    expect(within(panel).getByText("No unread notifications")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications", hidden: true })).toBeInTheDocument();
  });

  it("a notification delivered live appears at once with the server's unread count", async () => {
    vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page(NOTES.slice(1), 1));
    const user = userEvent.setup();
    renderBell();
    // The panel is open while the notification arrives.
    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }, LOADED));
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    await waitFor(() => expect(within(panel).getAllByRole("listitem")).toHaveLength(2));
    act(() => stream.push?.({ type: "notification.created", unread: 2, notification: note({ id: "n9", title: "New order #42", createdAt: new Date().toISOString() }) }));
    await waitFor(() => expect(within(panel).getAllByRole("listitem")).toHaveLength(3));
    expect(within(within(panel).getAllByRole("listitem")[0]).getByText("New order #42")).toBeInTheDocument(); // newest first
    expect(within(panel).getByText("2 unread")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications, 2 unread", hidden: true })).toBeInTheDocument();
    expect(screen.getByRole("status", { hidden: true })).toHaveTextContent("2 unread notifications"); // announced to screen readers
    // The same notification pushed twice is listed once.
    act(() => stream.push?.({ type: "notification.created", unread: 2, notification: note({ id: "n9", title: "New order #42", createdAt: new Date().toISOString() }) }));
    expect(within(panel).getAllByRole("listitem")).toHaveLength(3);
  });

  it("re-reads what is stored after a reconnect and on each poll, so nothing sent while offline is missed", async () => {
    const list = vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page([], 0));
    renderBell();
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    list.mockResolvedValue(page(NOTES, 2)); // arrived while the connection was down
    await act(async () => { stream.connected?.(); });
    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeInTheDocument();
    list.mockResolvedValue(page(NOTES, 3, 12));
    await act(async () => { stream.poll?.(); });
    expect(await screen.findByRole("button", { name: "Notifications, 3 unread" })).toBeInTheDocument();
  });

  it("a failed load says so with a retry instead of 'no notifications'", async () => {
    const list = vi.spyOn(adminNotificationApi, "list").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    const user = userEvent.setup();
    renderBell();
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Notifications could not be loaded. We could not reach Caffino Grand.");
    expect(within(panel).queryByText("No notifications yet")).toBeNull();
    list.mockResolvedValue(page(NOTES, 2));
    await user.click(within(panel).getByRole("button", { name: "Try again" }));
    expect(await within(panel).findByText("New order #41")).toBeInTheDocument();
  });
});

describe("Notifications page", () => {
  function renderPage(staff = PREVIEW_STAFF.owner) {
    vi.spyOn(adminNotificationApi, "preferences").mockResolvedValue([
      { topic: "ORDERS", enabled: true, available: true }, { topic: "PAYMENTS", enabled: true, available: staff !== PREVIEW_STAFF.kitchen },
    ]);
    return render(<ToastProvider><StaffNotificationsProvider><NotificationsBoard staff={staff} /></StaffNotificationsProvider></ToastProvider>);
  }

  it("lists all notifications with paging and an unread filter, read from the server", async () => {
    const list = vi.spyOn(adminNotificationApi, "list").mockImplementation(async (q = {}) =>
      q.size === 10 ? page(NOTES, 2) : { ...page(q.unreadOnly ? NOTES.slice(0, 2) : NOTES, 2, q.unreadOnly ? 2 : 45), size: 20, totalPages: q.unreadOnly ? 1 : 3, page: q.page ?? 0 });
    const user = userEvent.setup();
    renderPage();
    const region = await screen.findByRole("region", { name: "Notifications" }, LOADED);
    await waitFor(() => expect(within(region).getAllByRole("listitem")).toHaveLength(3));
    expect(screen.getByText("45 notifications · 2 unread in total")).toBeInTheDocument();

    await user.click(within(region).getByRole("button", { name: "Page 2" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ unreadOnly: false, page: 1, size: 20 }));

    await user.click(within(screen.getByRole("group", { name: "Notifications to show" })).getByRole("button", { name: /^Unread/ }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ unreadOnly: true, page: 0, size: 20 }));
    await waitFor(() => expect(within(region).getAllByRole("listitem")).toHaveLength(2));
    expect(screen.getByText("2 notifications unread · 2 unread in total")).toBeInTheDocument();
  });

  it("follows the bell: a live notification and 'Mark all as read' both re-read the list", async () => {
    const list = vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page(NOTES, 2));
    const markAll = vi.spyOn(adminNotificationApi, "markAllRead").mockResolvedValue({ unread: 0 });
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("region", { name: "Notifications" }, LOADED);
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" })).toBeEnabled());
    const before = list.mock.calls.length;
    act(() => stream.push?.({ type: "notification.created", unread: 3, notification: note({ id: "n9", title: "New order #42" }) }));
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(before));

    await user.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(markAll).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("All notifications marked as read.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled());
  });

  it("every role can set its own preferences here, limited to the topics it receives", async () => {
    vi.spyOn(adminNotificationApi, "list").mockResolvedValue(page([], 0));
    renderPage(PREVIEW_STAFF.kitchen);
    const prefs = await screen.findByRole("region", { name: "Your notifications" }, LOADED);
    expect(await within(prefs).findByRole("switch", { name: "Orders" })).toBeInTheDocument();
    expect(within(prefs).queryByRole("switch", { name: "Payments" })).toBeNull();
    expect(screen.getByText("No notifications yet")).toBeInTheDocument();
  });
});
