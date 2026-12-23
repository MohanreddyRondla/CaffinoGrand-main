import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminCustomerApi, type CustomerDetail, type CustomerPage, type CustomerRow, type HistoryPage } from "@/lib/admin-customers";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { renderWithProviders } from "@/test/render";
import { CustomersBoard } from "./CustomersBoard";

// Phase 10 customer directory. Every API call is mocked; the server enforces the same rules again.

vi.setConfig({ testTimeout: 20_000 });

const LOADED = { timeout: 10_000 };
const MANAGER = ["customers.view", "payments.view"];
const OWNER = [...MANAGER, "customers.export"];
const staff = (permissions: string[]): StaffProfile =>
  ({ id: "u1", email: "o@caffino.test", displayName: "Owner", roles: ["OWNER"], permissions } as unknown as StaffProfile);

const row = (over: Partial<CustomerRow>): CustomerRow => ({
  id: "c1", name: "Test Asha", phone: "+919876543210", registeredAt: "2026-10-05T06:30:00Z", orders: 4, tableBookings: 1, hallEnquiries: 1,
  lastActivityAt: "2026-10-05T14:50:00Z", totalSpent: "800.00", ...over,
});
const ROWS = [row({}), row({ id: "c2", name: null, phone: "+919000011111", orders: 0, tableBookings: 0, hallEnquiries: 0, lastActivityAt: null, totalSpent: "0.00" })];
const page = (customers: CustomerRow[], total = customers.length): CustomerPage => ({ customers, page: 0, size: 25, totalPages: Math.max(1, Math.ceil(total / 25)), total });
const DETAIL: CustomerDetail = {
  id: "c1", name: "Test Asha", phone: "+919876543210", phoneVerifiedAt: "2026-10-05T06:30:00Z", email: null, status: "ACTIVE",
  registeredAt: "2026-10-05T06:30:00Z", lastSignInAt: null, vehicleNumber: null, vehicleDescription: null, orders: 4, tableBookings: 1, hallEnquiries: 1,
  lastActivityAt: "2026-10-05T14:50:00Z", totalSpent: "800.00",
  addresses: [{ label: "Home", line1: "12 Test Street", line2: null, landmark: null, city: "Karimnagar", state: "Telangana", postalCode: "505001", isDefault: true }],
};
const history = <T,>(rows: T[], total = rows.length): HistoryPage<T> => ({ rows, page: 0, size: 10, totalPages: Math.max(1, Math.ceil(total / 10)), total });

const table = () => screen.getByRole("table", { name: "Customers" });
const ready = () => waitFor(() => expect(within(table()).getByText("Test Asha")).toBeInTheDocument(), LOADED);

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("Customers board", () => {
  it("lists the customers the API returns with formatted numbers and money", async () => {
    vi.spyOn(adminCustomerApi, "list").mockResolvedValue(page(ROWS));
    renderWithProviders(<CustomersBoard staff={staff(MANAGER)} />);
    await ready();
    expect(screen.getByText("2 customers · verified by OTP")).toBeInTheDocument();
    const rows = within(table()).getAllByRole("row");
    expect(within(rows[1]).getByText("+91 98765 43210")).toBeInTheDocument();
    expect(within(rows[1]).getByText("₹800")).toBeInTheDocument();
    expect(within(rows[1]).getByText("2")).toBeInTheDocument(); // 1 table booking + 1 party hall enquiry
    expect(within(rows[2]).getByText("Name not given")).toBeInTheDocument();
    expect(within(rows[2]).getByText("None yet")).toBeInTheDocument();
    expect(within(rows[2]).getByText("₹0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", "/privacy");
  });

  it("searches, filters, sorts and pages on the server", async () => {
    const list = vi.spyOn(adminCustomerApi, "list").mockResolvedValue(page(ROWS, 60));
    const user = userEvent.setup();
    renderWithProviders(<CustomersBoard staff={staff(MANAGER)} />);
    await ready();
    expect(list).toHaveBeenLastCalledWith({ q: "", filter: "ALL", sort: "REGISTERED", page: 0, size: 25 });

    await user.click(screen.getByRole("button", { name: "Page 3" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));

    await user.type(screen.getByRole("searchbox", { name: "Search customers by name or mobile number" }), "98765");
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ q: "98765", page: 0 })));
    await waitFor(() => expect(screen.getByText(/customers found/)).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Have ordered" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ filter: "ORDERED", page: 0 })));

    await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "SPENT");
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "SPENT" })));
  });

  it("a failed request shows an error with a retry, never an empty list", async () => {
    const list = vi.spyOn(adminCustomerApi, "list").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    renderWithProviders(<CustomersBoard staff={staff(MANAGER)} />);
    expect(await screen.findByRole("heading", { name: "Customers could not be loaded" }, LOADED)).toBeInTheDocument();
    expect(screen.getByText("The customer list could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("No customers yet")).toBeNull();
    list.mockResolvedValue(page(ROWS));
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    await ready();
  });

  it("says when there are no customers, and when a search finds none", async () => {
    const list = vi.spyOn(adminCustomerApi, "list").mockResolvedValue(page([]));
    const user = userEvent.setup();
    renderWithProviders(<CustomersBoard staff={staff(OWNER)} />);
    expect(await screen.findByRole("heading", { name: "No customers yet" }, LOADED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    await user.type(screen.getByRole("searchbox", { name: "Search customers by name or mobile number" }), "zzz");
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ q: "zzz" })));
    expect(await screen.findByRole("heading", { name: "No customers match" })).toBeInTheDocument();
  });

  it("Export CSV is for the Owner only and reports success or failure", async () => {
    vi.spyOn(adminCustomerApi, "list").mockResolvedValue(page(ROWS));
    const exportCsv = vi.spyOn(adminCustomerApi, "exportCsv").mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "You do not have access to this resource."));
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<CustomersBoard staff={staff(MANAGER)} />);
    await ready();
    expect(screen.queryByRole("button", { name: "Export CSV" })).toBeNull();
    unmount();

    renderWithProviders(<CustomersBoard staff={staff(OWNER)} />);
    await ready();
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText("Customer list exported. The download has started.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have access to this resource.");
    expect(exportCsv).toHaveBeenCalledTimes(2);
  });
});

describe("Customer detail drawer", () => {
  function mockDetail() {
    vi.spyOn(adminCustomerApi, "list").mockResolvedValue(page(ROWS));
    vi.spyOn(adminCustomerApi, "detail").mockResolvedValue(DETAIL);
    return {
      orders: vi.spyOn(adminCustomerApi, "orders").mockResolvedValue(history([
        { orderNumber: 31, placedAt: "2026-10-05T08:30:00Z", status: "COMPLETED", fulfilmentType: "DRIVE_IN", total: "550.00", paymentStatus: "PARTIALLY_REFUNDED", paymentMethod: "ONLINE" },
      ], 14)),
      bookings: vi.spyOn(adminCustomerApi, "tableBookings").mockResolvedValue(history([
        { bookingNumber: 7, startsAt: "2026-10-10T13:30:00Z", partySize: 4, status: "CONFIRMED", source: "ONLINE" },
      ])),
      hall: vi.spyOn(adminCustomerApi, "hallEnquiries").mockResolvedValue(history([
        { enquiryNumber: 3, eventDate: "2026-12-20", eventType: "BIRTHDAY", guestCount: 80, status: "QUOTED", quotedAmount: "40000.00", advancePaid: "10000.00", createdAt: "2026-10-05T14:50:00Z" },
      ])),
      payments: vi.spyOn(adminCustomerApi, "payments").mockResolvedValue(history([
        { kind: "ORDER" as const, reference: 31, purpose: "ORDER", method: "RAZORPAY", status: "PARTIALLY_REFUNDED", amount: "550.00", refunded: "150.00", at: "2026-10-05T08:31:00Z" },
        { kind: "PARTY_HALL" as const, reference: 3, purpose: "ADVANCE", method: "UPI_MANUAL", status: "RECEIVED", amount: "10000.00", refunded: "0.00", at: "2026-10-05T15:06:00Z" },
      ])),
    };
  }

  it("shows the profile, addresses and each history, paged on the server", async () => {
    const api = mockDetail();
    const user = userEvent.setup();
    renderWithProviders(<CustomersBoard staff={staff(OWNER)} />);
    await ready();
    await user.click(within(table()).getByRole("button", { name: "View Test Asha +91 98765 43210" }));
    const drawer = screen.getByRole("dialog", { name: "Test Asha" });
    expect(await within(drawer).findByText("Verified by OTP")).toBeInTheDocument();
    expect(within(drawer).getByText("Active")).toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: "+91 98765 43210" })).toHaveAttribute("href", "tel:+919876543210");
    expect(within(drawer).getByText("12 Test Street, Karimnagar, Telangana, 505001")).toBeInTheDocument();
    expect(within(drawer).getByText("₹800")).toBeInTheDocument();

    expect(await within(drawer).findByText("Order #31")).toBeInTheDocument();
    expect(within(drawer).getByText("₹550")).toBeInTheDocument();
    expect(within(drawer).getByText("Picked up")).toBeInTheDocument();
    expect(within(drawer).getByText("Part refunded")).toBeInTheDocument();
    expect(within(drawer).getByText(/Drive-in · Online/)).toBeInTheDocument();
    await user.click(within(drawer).getByRole("button", { name: "Page 2" }));
    await waitFor(() => expect(api.orders).toHaveBeenLastCalledWith("c1", 1));

    await user.click(within(drawer).getByRole("button", { name: /^Table bookings/ }));
    expect(await within(drawer).findByText("Booking #7")).toBeInTheDocument();
    expect(within(drawer).getByText(/4 guests/)).toBeInTheDocument();

    await user.click(within(drawer).getByRole("button", { name: /^Party hall/ }));
    expect(await within(drawer).findByText("Enquiry #3")).toBeInTheDocument();
    expect(within(drawer).getByText("₹40,000")).toBeInTheDocument();
    expect(within(drawer).getByText("Received so far: ₹10,000")).toBeInTheDocument();

    await user.click(within(drawer).getByRole("button", { name: "Payments" }));
    expect(await within(drawer).findByText("Order · Order #31")).toBeInTheDocument();
    expect(within(drawer).getByText("Refunded: ₹150")).toBeInTheDocument();
    expect(within(drawer).getByText("Hall advance · Enquiry #3")).toBeInTheDocument();
    expect(within(drawer).getByText("Received")).toBeInTheDocument();
    // Read-only: no control changes the customer.
    expect(within(drawer).queryByRole("button", { name: /edit|delete|suspend|block|disable/i })).toBeNull();
  });

  it("hides payment history from staff without payments.view and reports a failed history load", async () => {
    const api = mockDetail();
    api.orders.mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again."));
    const user = userEvent.setup();
    renderWithProviders(<CustomersBoard staff={staff(["customers.view"])} />);
    await ready();
    await user.click(within(table()).getByRole("button", { name: "View Test Asha +91 98765 43210" }));
    const drawer = screen.getByRole("dialog", { name: "Test Asha" });
    expect(await within(drawer).findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
    expect(within(drawer).queryByText("No orders yet.")).toBeNull();
    expect(within(drawer).queryByRole("button", { name: "Payments" })).toBeNull();
    expect(api.payments).not.toHaveBeenCalled();

    api.orders.mockResolvedValue(history([]));
    await user.click(within(drawer).getByRole("button", { name: "Try again" }));
    expect(await within(drawer).findByText("No orders yet.")).toBeInTheDocument();
  });
});
