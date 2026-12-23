import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_STAFF } from "@/app/dev/fixtures";
import { adminReportApi, type Dashboard } from "@/lib/admin-reports";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { DashboardView } from "./DashboardView";

// Phase 10: the admin overview connected to real data. The API is mocked; the rule under test is that the
// screen shows exactly what the API returned, and never a number when it returned nothing.

// Keeps the live-update callbacks so a test can deliver an order event or the next poll.
const live: { update?: () => void; poll?: () => void; enabled?: boolean } = {};
vi.mock("@/lib/realtime", () => ({
  useOrderUpdates: (onUpdate: () => void, onPoll: () => void, options: { enabled?: boolean }) => {
    live.update = onUpdate;
    live.poll = onPoll;
    live.enabled = options.enabled;
  },
}));

const LOADED = { timeout: 10_000 };

const TODAY: Dashboard = {
  businessDate: "2026-11-16", timezone: "Asia/Kolkata", generatedAt: "2026-11-16T06:30:00Z",
  ordersToday: 12, activeOrders: 3, revenueToday: "1550.00", collectedToday: "1700.00", refundedToday: "150.00",
  tableBookingsToday: 2, bookingsAwaitingApproval: 1, guestsToday: 4, openHallEnquiries: 2,
  liveOrders: [{ orderNumber: 41, status: "PLACED", fulfilmentType: "DRIVE_IN", total: "300.00", paymentStatus: "UNPAID", itemCount: 1, placedAt: "2026-11-16T06:00:00Z" }],
  todaysBookings: [
    { bookingNumber: 7, startsAt: "2026-11-16T07:30:00Z", partySize: 4, status: "CONFIRMED", guestName: "Test Guest" },
    { bookingNumber: 8, startsAt: "2026-11-16T08:30:00Z", partySize: 2, status: "PENDING_APPROVAL", guestName: "Test Guest Two" },
  ],
  hallEnquiries: [{ enquiryNumber: 3, eventDate: "2026-12-26", eventType: "BIRTHDAY", guestCount: 60, status: "QUOTED", createdAt: "2026-11-16T05:00:00Z" }],
};

const EMPTY: Dashboard = {
  ...TODAY, ordersToday: 0, activeOrders: 0, revenueToday: "0.00", collectedToday: "0.00", refundedToday: "0.00", tableBookingsToday: 0,
  bookingsAwaitingApproval: 0, guestsToday: 0, openHallEnquiries: 0, liveOrders: [], todaysBookings: [], hallEnquiries: [],
};

const glance = () => screen.getByRole("region", { name: "Today at a glance" });
const card = (label: RegExp) => within(glance()).getByRole("link", { name: label }).closest("div")!.parentElement!;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("Overview dashboard", () => {
  it("shows today's real figures and lists, and no longer says 'not connected'", async () => {
    vi.spyOn(adminReportApi, "dashboard").mockResolvedValue(TODAY);
    render(<DashboardView staff={PREVIEW_STAFF.owner} />);
    await waitFor(() => expect(card(/^Today's orders/)).toHaveTextContent("3 in progress now"), LOADED);
    expect(screen.queryByText(/not connected/i)).toBeNull();

    // Screen readers get each final figure at once (the visible digits count up to it).
    expect(within(card(/^Today's orders/)).getByText("12", { selector: ".sr-only" })).toBeInTheDocument();
    expect(within(card(/^Revenue today/)).getByText("₹1,550", { selector: ".sr-only" })).toBeInTheDocument();
    expect(card(/^Revenue today/)).toHaveTextContent("Received ₹1,700, refunded ₹150");
    expect(within(card(/^Table bookings today/)).getByText("2", { selector: ".sr-only" })).toBeInTheDocument();
    expect(card(/^Table bookings today/)).toHaveTextContent("4 guests · 1 awaiting approval");
    expect(within(card(/^Open party enquiries/)).getByText("2", { selector: ".sr-only" })).toBeInTheDocument();

    const orders = screen.getByRole("region", { name: "Live orders" });
    expect(within(orders).getByRole("link", { name: "Order #41" })).toHaveAttribute("href", "/admin/orders");
    expect(within(orders).getByText("New")).toBeInTheDocument();
    expect(within(orders).getByText("₹300")).toBeInTheDocument();
    expect(within(orders).getByText(/Drive-in pickup · 1 item/)).toBeInTheDocument();
    expect(within(orders).getByRole("link", { name: "View all" })).toHaveAttribute("href", "/admin/orders");

    const bookings = screen.getByRole("region", { name: "Today's bookings" });
    expect(within(bookings).getByText(/4 guests/)).toBeInTheDocument();
    expect(within(bookings).getByText("Confirmed")).toBeInTheDocument();
    expect(within(bookings).getByText("Approval")).toBeInTheDocument();

    const hall = screen.getByRole("region", { name: "Party hall enquiries" });
    expect(within(hall).getByText("Enquiry #3 · Birthday")).toBeInTheDocument();
    expect(within(hall).getByText("Quotation sent")).toBeInTheDocument();

    expect(screen.getByText(/Figures for 16 November 2026 \(India time\)/)).toBeInTheDocument();
    expect(screen.getByText(/it is not the value of today's orders/)).toBeInTheDocument();
  });

  it("shows skeletons while loading, not dashes or zeros", async () => {
    let finish!: (d: Dashboard) => void;
    vi.spyOn(adminReportApi, "dashboard").mockReturnValue(new Promise<Dashboard>((resolve) => { finish = resolve; }));
    render(<DashboardView staff={PREVIEW_STAFF.owner} />);
    expect(glance()).toHaveAttribute("aria-busy", "true");
    expect(within(glance()).queryByText("0")).toBeNull();
    expect(within(glance()).queryByText("Not available")).toBeNull();
    expect(screen.getByRole("region", { name: "Live orders" }).querySelector("[aria-busy=true]")).not.toBeNull();
    await act(async () => { finish(EMPTY); });
    await waitFor(() => expect(glance()).not.toHaveAttribute("aria-busy"));
  });

  it("an empty day is a real zero, with empty states that link to each screen", async () => {
    vi.spyOn(adminReportApi, "dashboard").mockResolvedValue(EMPTY);
    render(<DashboardView staff={PREVIEW_STAFF.owner} />);
    expect(await screen.findByRole("heading", { name: "No orders in progress" }, LOADED)).toBeInTheDocument();
    expect(within(card(/^Today's orders/)).getByText("0", { selector: ".sr-only" })).toBeInTheDocument();
    expect(within(card(/^Revenue today/)).getByText("₹0", { selector: ".sr-only" })).toBeInTheDocument();
    expect(card(/^Revenue today/)).toHaveTextContent("Money received, less refunds");
    expect(screen.getByRole("heading", { name: "No bookings still to come today" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No open enquiries" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open orders" })).toHaveAttribute("href", "/admin/orders");
    expect(screen.queryByRole("link", { name: "View all" })).toBeNull();
  });

  it("a failed request is an error with a retry and never becomes zero", async () => {
    const dashboard = vi.spyOn(adminReportApi, "dashboard").mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again."));
    const user = userEvent.setup();
    render(<DashboardView staff={PREVIEW_STAFF.owner} />);
    const alert = await screen.findByRole("alert", {}, LOADED);
    expect(alert).toHaveTextContent("Today's figures could not be loaded");
    expect(alert).toHaveTextContent("Nothing is shown rather than a figure that might be wrong.");
    expect(within(glance()).getAllByText("Not available")).toHaveLength(4);
    expect(within(glance()).getAllByText("Could not load")).toHaveLength(4);
    expect(glance().textContent).not.toMatch(/\d/);
    expect(screen.queryByRole("heading", { name: "No orders in progress" })).toBeNull(); // not presented as "nothing today"
    expect(within(screen.getByRole("region", { name: "Live orders" })).getByText(/Not loaded/)).toBeInTheDocument();

    dashboard.mockResolvedValue(TODAY);
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(card(/^Today's orders/)).toHaveTextContent("3 in progress now"), LOADED);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a failed refresh keeps the last real figures and says when they were read", async () => {
    const dashboard = vi.spyOn(adminReportApi, "dashboard").mockResolvedValue(TODAY);
    render(<DashboardView staff={PREVIEW_STAFF.owner} />);
    await waitFor(() => expect(card(/^Today's orders/)).toHaveTextContent("3 in progress now"), LOADED);
    dashboard.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    await act(async () => { live.poll?.(); });
    expect(await screen.findByRole("status")).toHaveTextContent("The figures could not be refreshed. Showing what was read at 12:00 PM.");
    expect(within(card(/^Today's orders/)).getByText("12", { selector: ".sr-only" })).toBeInTheDocument();
  });

  it("refreshes when an order changes", async () => {
    const dashboard = vi.spyOn(adminReportApi, "dashboard").mockResolvedValue(TODAY);
    render(<DashboardView staff={PREVIEW_STAFF.owner} />);
    await waitFor(() => expect(card(/^Today's orders/)).toHaveTextContent("3 in progress now"), LOADED);
    expect(live.enabled).toBe(true);
    dashboard.mockResolvedValue({ ...TODAY, ordersToday: 13, activeOrders: 4 });
    await act(async () => { live.update?.(); });
    await waitFor(() => expect(card(/^Today's orders/)).toHaveTextContent("4 in progress now"));
    expect(dashboard).toHaveBeenCalledTimes(2);
  });

  it("shows only the sections the staff member may see", async () => {
    // The API returns null for sections without permission; the screen shows no card or panel for them.
    const limited: StaffProfile = { ...PREVIEW_STAFF.kitchen, permissions: ["dashboard.view", "orders.view"] };
    vi.spyOn(adminReportApi, "dashboard").mockResolvedValue({
      ...TODAY, revenueToday: null, collectedToday: null, refundedToday: null, tableBookingsToday: null, bookingsAwaitingApproval: null,
      guestsToday: null, openHallEnquiries: null, todaysBookings: null, hallEnquiries: null,
    });
    render(<DashboardView staff={limited} />);
    await waitFor(() => expect(card(/^Today's orders/)).toHaveTextContent("3 in progress now"), LOADED);
    expect(within(glance()).getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("Revenue today")).toBeNull();
    expect(screen.queryByRole("region", { name: "Today's bookings" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Party hall enquiries" })).toBeNull();
    expect(glance().textContent).not.toMatch(/₹/); // no revenue figure of any kind
  });
});
