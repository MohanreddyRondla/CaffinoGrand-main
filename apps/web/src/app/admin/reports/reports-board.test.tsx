import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BarChart, ShareList } from "@/components/admin/Charts";
import { adminReportApi, type Reports } from "@/lib/admin-reports";
import { ApiError } from "@/lib/api";
import { renderWithProviders } from "@/test/render";
import { ReportsBoard } from "./ReportsBoard";

// Phase 10 reports screen. Every API call is mocked; the figures on screen must be exactly what the API returned.

vi.setConfig({ testTimeout: 20_000 });

const LOADED = { timeout: 10_000 };

/** Two business days, matching the backend test data (5 and 6 October 2026). */
const REPORT: Reports = {
  period: { range: "CUSTOM", from: "2026-10-05", to: "2026-10-06", days: 2, timezone: "Asia/Kolkata" },
  sales: {
    orders: 6, billedOrders: 4, grossSales: "1280.00", discounts: "50.00", netSales: "1230.00", collected: "1330.00", refunds: "450.00",
    netCollected: "880.00", averageOrderValue: "307.50",
    byOrderType: [{ key: "SELF_PICKUP", count: 3, amount: "680.00" }, { key: "DRIVE_IN", count: 1, amount: "550.00" }],
    byPaymentMethod: [{ key: "RAZORPAY", count: 2, amount: "850.00" }, { key: "CASH", count: 2, amount: "480.00" }],
    daily: [
      { date: "2026-10-05", orders: 5, netSales: "1150.00", collected: "1250.00", refunds: "300.00" },
      { date: "2026-10-06", orders: 1, netSales: "80.00", collected: "80.00", refunds: "150.00" },
    ],
  },
  orders: {
    orders: 6, completed: 3, cancelled: 1, rejected: 1, inProgress: 1,
    byStatus: [{ status: "COMPLETED", count: 3 }, { status: "CANCELLED", count: 1 }, { status: "PLACED", count: 1 }, { status: "REJECTED", count: 1 }],
    byPickupType: [{ key: "SELF_PICKUP", count: 5, amount: "680.00" }, { key: "DRIVE_IN", count: 1, amount: "550.00" }],
    averageOrderValue: "307.50",
    popularDishes: [{ name: "Test Thali", category: "Test Dishes", quantity: 6, sales: "1200.00" }, { name: "Test Lassi", category: "Test Dishes", quantity: 1, sales: "80.00" }],
  },
  menu: {
    bestSellers: [{ name: "Test Thali", category: "Test Dishes", quantity: 6, sales: "1200.00" }], itemsSold: 7,
    byCategory: [{ key: "Test Dishes", count: 7, amount: "1280.00" }],
    noSales: [{ name: "Test Unsold", category: "Test Dishes", available: false }], noSalesTotal: 1,
  },
  tableBookings: {
    bookings: 5, pendingApproval: 1, confirmed: 2, seated: 0, completed: 1, cancelled: 1, declined: 0, noShow: 0, guests: 11, guestsServed: 2,
    daily: [{ date: "2026-10-05", bookings: 2, guests: 6 }, { date: "2026-10-06", bookings: 1, guests: 5 }],
  },
  partyHall: { enquiries: 4, newEnquiries: 2, quotationsSent: 1, datesHeld: 0, confirmed: 0, completed: 0, lost: 1, received: "10000.00", outstanding: "0.00", outstandingEvents: 0 },
  payments: {
    successful: 5, successfulAmount: "11330.00", failed: 1, pending: 1, refunds: 2, refundAmount: "450.00", refundsPending: 0, refundsFailed: 1,
    byMethod: [{ key: "UPI_MANUAL", count: 1, amount: "10000.00" }, { key: "RAZORPAY", count: 2, amount: "850.00" }, { key: "CASH", count: 2, amount: "480.00" }],
    reconciliation: { lastRunAt: "2026-10-05T08:23:20Z", lastRunIssues: 2, providerReachable: true, runsWithIssues: 1 },
  },
};

const EMPTY: Reports = {
  period: { range: "TODAY", from: "2026-11-16", to: "2026-11-16", days: 1, timezone: "Asia/Kolkata" },
  sales: { orders: 0, billedOrders: 0, grossSales: "0.00", discounts: "0.00", netSales: "0.00", collected: "0.00", refunds: "0.00", netCollected: "0.00", averageOrderValue: null, byOrderType: [], byPaymentMethod: [], daily: [{ date: "2026-11-16", orders: 0, netSales: "0.00", collected: "0.00", refunds: "0.00" }] },
  orders: { orders: 0, completed: 0, cancelled: 0, rejected: 0, inProgress: 0, byStatus: [], byPickupType: [], averageOrderValue: null, popularDishes: [] },
  menu: { bestSellers: [], itemsSold: 0, byCategory: [], noSales: [], noSalesTotal: 0 },
  tableBookings: { bookings: 0, pendingApproval: 0, confirmed: 0, seated: 0, completed: 0, cancelled: 0, declined: 0, noShow: 0, guests: 0, guestsServed: 0, daily: [{ date: "2026-11-16", bookings: 0, guests: 0 }] },
  partyHall: { enquiries: 0, newEnquiries: 0, quotationsSent: 0, datesHeld: 0, confirmed: 0, completed: 0, lost: 0, received: "0.00", outstanding: "0.00", outstandingEvents: 0 },
  payments: null,
};

const section = (name: string) => within(screen.getByRole("group", { name: "Report" })).getByRole("button", { name });
const range = (name: string) => within(screen.getByRole("group", { name: "Report period" })).getByRole("button", { name });
const figure = (region: HTMLElement, term: string) => within(region).getByText(term).closest("div")!;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("Reports board", () => {
  it("shows exactly the figures the API returned, with how they are counted", async () => {
    const reports = vi.spyOn(adminReportApi, "reports").mockResolvedValue(REPORT);
    renderWithProviders(<ReportsBoard />);
    await screen.findByRole("region", { name: "Sales report" }, LOADED);
    expect(screen.getByText("5 Oct 2026 to 6 Oct 2026")).toBeInTheDocument(); // the period the API resolved, in India time
    expect(reports).toHaveBeenCalledWith({ range: "TODAY" }); // today by default

    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByText("₹880")).toBeInTheDocument();                 // revenue = net collected, not order totals
    expect(within(summary).getByText("Money received, less refunds")).toBeInTheDocument();
    expect(within(summary).getByText("₹307.50")).toBeInTheDocument();
    expect(within(summary).getByText("4 billed")).toBeInTheDocument();
    expect(within(summary).getByText("11 guests expected")).toBeInTheDocument();

    const sales = screen.getByRole("region", { name: "Sales report" });
    expect(figure(sales, "Gross sales (items, GST and packaging)")).toHaveTextContent("₹1,280");
    expect(figure(sales, "Discounts")).toHaveTextContent("₹50");
    expect(figure(sales, "Net sales")).toHaveTextContent("₹1,230");
    expect(figure(sales, "Collected")).toHaveTextContent("₹1,330");
    expect(figure(sales, "Refunds")).toHaveTextContent("₹450");
    expect(figure(sales, "Net collected")).toHaveTextContent("₹880");
    expect(within(sales).getByText(/An unpaid, failed or pending payment is never revenue/)).toBeInTheDocument();

    const pickup = within(sales).getByRole("list", { name: "Billed orders by pickup type" });
    expect(within(pickup).getByText("Self pickup")).toBeInTheDocument();
    expect(pickup).toHaveTextContent("3 orders (75%)");
    expect(pickup).toHaveTextContent("1 order (25%)");
    expect(within(sales).getByText("Delivery is not available.")).toBeInTheDocument();
    const methods = within(sales).getByRole("list", { name: "Money received by payment method" });
    expect(methods).toHaveTextContent("Online (UPI, cards, net banking) · 2 payments₹850 (64%)");
    expect(methods).toHaveTextContent("Cash at pickup · 2 payments₹480 (36%)");
  });

  it("the chart is an image with a summary and the same data as a table", async () => {
    vi.spyOn(adminReportApi, "reports").mockResolvedValue(REPORT);
    renderWithProviders(<ReportsBoard />);
    const chart = await screen.findByRole("img", { name: /Money received for food orders per day.*column chart, 2 days, highest ₹1,250/ }, LOADED);
    expect(chart).toBeInTheDocument();
    const data = screen.getByRole("table", { name: /Money received for food orders per day/ });
    const rows = within(data).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent("5 Oct 2026₹1,250");
    expect(rows[2]).toHaveTextContent("6 Oct 2026₹80");
  });

  it("each report section shows its own figures", async () => {
    vi.spyOn(adminReportApi, "reports").mockResolvedValue(REPORT);
    const user = userEvent.setup();
    renderWithProviders(<ReportsBoard />);
    await screen.findByRole("region", { name: "Sales report" }, LOADED);

    await user.click(section("Orders"));
    const orders = screen.getByRole("region", { name: "Order report" });
    expect(figure(orders, "Completed (handed over)")).toHaveTextContent("3");
    expect(figure(orders, "In progress")).toHaveTextContent("1");
    const statuses = within(orders).getByRole("list", { name: "Orders by status" });
    expect(statuses).toHaveTextContent("Picked up3 (50%)");
    expect(statuses).toHaveTextContent("New1 (17%)");
    expect(within(orders).getByText("Test Thali")).toBeInTheDocument();
    expect(within(orders).getByText("6 sold")).toBeInTheDocument();

    await user.click(section("Menu"));
    const menu = screen.getByRole("region", { name: "Menu report" });
    expect(figure(menu, "Items sold")).toHaveTextContent("7");
    expect(within(menu).getByText("Test Unsold")).toBeInTheDocument();
    expect(within(menu).getByText("Unavailable")).toBeInTheDocument();

    await user.click(section("Table bookings"));
    const bookings = screen.getByRole("region", { name: "Table booking report" });
    expect(figure(bookings, "Awaiting approval")).toHaveTextContent("1");
    expect(figure(bookings, "Guests expected")).toHaveTextContent("11");
    expect(within(bookings).getByText(/a booking awaiting approval is not confirmed/)).toBeInTheDocument();

    await user.click(section("Party hall"));
    const hall = screen.getByRole("region", { name: "Party hall report" });
    expect(figure(hall, "Received in this period")).toHaveTextContent("₹10,000");
    expect(figure(hall, "Lost")).toHaveTextContent("1");

    await user.click(section("Payments"));
    const payments = screen.getByRole("region", { name: "Payment report" });
    expect(figure(payments, "Amount received")).toHaveTextContent("₹11,330");
    expect(figure(payments, "Refunds that failed")).toHaveTextContent("1");
    expect(figure(payments, "Issues found by the last check")).toHaveTextContent("2");
    expect(within(payments).getByRole("list", { name: "Money received by payment method" })).toHaveTextContent("UPI (party hall) · 1 payment₹10,000 (88%)");
  });

  it("an empty period says so: no flat chart, no average, no payment report without permission", async () => {
    vi.spyOn(adminReportApi, "reports").mockResolvedValue(EMPTY);
    const user = userEvent.setup();
    renderWithProviders(<ReportsBoard />);
    expect(await screen.findByText("No money was received for food orders in this period.", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /column chart/ })).toBeNull();
    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByText("No billed orders")).toBeInTheDocument();
    expect(within(summary).getByText("₹0")).toBeInTheDocument();
    const sales = screen.getByRole("region", { name: "Sales report" });
    expect(figure(sales, "Average order value")).toHaveTextContent("—");
    expect(within(sales).getByText("No billed orders in this period.")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Report" })).queryByRole("button", { name: "Payments" })).toBeNull();
    await user.click(section("Orders"));
    expect(screen.getByText("No dishes were sold in this period.")).toBeInTheDocument();
  });

  it("changes the period on the server, including a validated custom range", async () => {
    const reports = vi.spyOn(adminReportApi, "reports").mockResolvedValue(REPORT);
    const user = userEvent.setup();
    renderWithProviders(<ReportsBoard />);
    await screen.findByRole("region", { name: "Sales report" }, LOADED);
    await user.click(range("Last 7 days"));
    await waitFor(() => expect(reports).toHaveBeenLastCalledWith({ range: "LAST_7_DAYS" }));
    expect(range("Last 7 days")).toHaveAttribute("aria-pressed", "true");

    await user.click(range("Custom"));
    const calls = reports.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Show report" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose both a start date and an end date.");
    await user.type(screen.getByLabelText(/^From/), "2026-10-06");
    await user.type(screen.getByLabelText(/^To/), "2026-10-05");
    await user.click(screen.getByRole("button", { name: "Show report" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The end date cannot be before the start date.");
    expect(reports).toHaveBeenCalledTimes(calls); // nothing requested for an invalid range

    await user.clear(screen.getByLabelText(/^From/));
    await user.type(screen.getByLabelText(/^From/), "2026-10-05");
    await user.clear(screen.getByLabelText(/^To/));
    await user.type(screen.getByLabelText(/^To/), "2026-10-06");
    await user.click(screen.getByRole("button", { name: "Show report" }));
    await waitFor(() => expect(reports).toHaveBeenLastCalledWith({ range: "CUSTOM", from: "2026-10-05", to: "2026-10-06" }));
  });

  it("exports the report shown, for the same period, and reports a failure", async () => {
    vi.spyOn(adminReportApi, "reports").mockResolvedValue(REPORT);
    const exportCsv = vi.spyOn(adminReportApi, "exportCsv").mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "You do not have access to this resource."));
    const user = userEvent.setup();
    renderWithProviders(<ReportsBoard />);
    const sales = await screen.findByRole("region", { name: "Sales report" }, LOADED);
    await user.click(within(sales).getByRole("button", { name: "Export CSV" }));
    expect(exportCsv).toHaveBeenCalledWith("SALES", { range: "TODAY" }, REPORT.period);
    expect(await screen.findByText("Report exported. The download has started.")).toBeInTheDocument();

    await user.click(section("Payments"));
    await user.click(within(screen.getByRole("region", { name: "Payment report" })).getByRole("button", { name: "Export CSV" }));
    expect(exportCsv).toHaveBeenLastCalledWith("PAYMENTS", { range: "TODAY" }, REPORT.period);
    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have access to this resource.");
  });

  it("a failed request shows an error and a retry, never zeros", async () => {
    const reports = vi.spyOn(adminReportApi, "reports").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    renderWithProviders(<ReportsBoard />);
    expect(await screen.findByRole("heading", { name: "Reports could not be loaded" }, LOADED)).toBeInTheDocument();
    expect(screen.queryByText("₹0")).toBeNull();
    expect(screen.queryByRole("region", { name: "Summary" })).toBeNull();
    reports.mockResolvedValue(REPORT);
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("region", { name: "Sales report" }, LOADED)).toBeInTheDocument();
  });
});

describe("Charts", () => {
  const bar = (label: string, value: number) => ({ label, longLabel: `${label} 2026`, value, display: `₹${value}` });

  it("bar heights are proportional to the values, from zero", () => {
    render(<BarChart caption="Test money" valueHeader="Collected" empty="Nothing" data={[bar("1 Oct", 100), bar("2 Oct", 50), bar("3 Oct", 0)]} />);
    const columns = [...screen.getByRole("img").children].map((c) => (c.lastElementChild as HTMLElement).style.height);
    expect(columns).toEqual(["100%", "50%", "2px"]);
    expect(screen.getByRole("img")).toHaveAccessibleName("Test money: column chart, 3 days, highest ₹100");
  });

  it("an all-zero or empty dataset shows the empty message instead of a chart", () => {
    const { rerender } = render(<BarChart caption="Test money" valueHeader="Collected" empty="Nothing received" data={[bar("1 Oct", 0)]} />);
    expect(screen.getByText("Nothing received")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
    rerender(<BarChart caption="Test money" valueHeader="Collected" empty="Nothing received" data={[]} />);
    expect(screen.getByText("Nothing received")).toBeInTheDocument();
  });

  it("shares add up from the values given and say so in text", () => {
    render(<ShareList label="Split" empty="None" rows={[{ key: "a", label: "A", value: 3, display: "3" }, { key: "b", label: "B", value: 1, display: "1" }]} />);
    expect(screen.getByRole("list", { name: "Split" })).toHaveTextContent("A3 (75%)");
    expect(screen.getByRole("list", { name: "Split" })).toHaveTextContent("B1 (25%)");
  });
});
