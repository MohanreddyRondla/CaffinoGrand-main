import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_STAFF } from "@/app/dev/fixtures";
import AdminHomePage from "@/app/admin/page";
import { BookingsBoard } from "@/app/admin/bookings/BookingsBoard";
import { OrdersBoard } from "@/app/admin/orders/OrdersBoard";
import { PaymentPanel } from "@/app/admin/payments/PaymentPanel";
import { DataTable } from "@/components/admin/DataTable";
import { ReasonDialog } from "@/components/ui/ReasonDialog";
import { adminReportApi } from "@/lib/admin-reports";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { staffAuth } from "@/lib/auth";
import { staffBookingApi, type AdminBooking, type AdminBookingList } from "@/lib/bookings";
import { kitchenApi } from "@/lib/orders";
import { staffPaymentsApi, type PaymentDetail } from "@/lib/payments";
import { statusInfo } from "@/lib/status";
import { renderWithProviders } from "@/test/render";
import { AdminFrame } from "./AdminFrame";

// Phase 9.5 Step 6: admin screens (presentation only; every API call is mocked).

vi.mock("@/lib/realtime", () => ({ useOrderUpdates: () => undefined }));

const LOADED = { timeout: 10_000 };
const LIMIT = 20_000;
const setPath = (p: string) => ((globalThis as { __pathname?: string }).__pathname = p);

beforeEach(() => {
  vi.restoreAllMocks();
  setPath("/admin");
});

describe("ReasonDialog", () => {
  it("requires a reason, links the error to the field and sends the trimmed text once", async () => {
    const onConfirm = vi.fn();
    render(<ReasonDialog open title="Reject order #7?" confirmLabel="Reject order" onConfirm={onConfirm} onCancel={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Reject order" }));
    const field = screen.getByRole("textbox", { name: /Reason/ });
    expect(field).toHaveAccessibleDescription("Please give a reason.");
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.type(field, "  Sold out  ");
    await userEvent.click(screen.getByRole("button", { name: "Reject order" }));
    expect(onConfirm).toHaveBeenCalledWith("Sold out");
  });

  it("starts empty every time it opens and cannot be dismissed while busy", async () => {
    const { rerender } = render(<ReasonDialog open title="Decline" confirmLabel="Decline booking" onConfirm={() => {}} onCancel={() => {}} />);
    await userEvent.type(screen.getByRole("textbox", { name: /Reason/ }), "Full");
    rerender(<ReasonDialog open={false} title="Decline" confirmLabel="Decline booking" onConfirm={() => {}} onCancel={() => {}} />);
    await new Promise((r) => setTimeout(r, 10));
    rerender(<ReasonDialog open title="Decline" confirmLabel="Decline booking" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("textbox", { name: /Reason/ })).toHaveValue("");
    rerender(<ReasonDialog open busy title="Decline" confirmLabel="Decline booking" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("button", { name: "Back", hidden: true })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Close", hidden: true })).toBeNull(); // no way to close while saving
  });
});

describe("DataTable", () => {
  it("highlights the selected row", () => {
    render(<DataTable caption="Rows" rows={[{ id: "a" }, { id: "b" }]} rowKey={(r) => r.id} isSelected={(r) => r.id === "b"}
      columns={[{ key: "id", header: "Id", cell: (r) => r.id }]} />);
    const rows = screen.getAllByRole("row").filter((r) => r.querySelector("td"));
    expect(rows[1]).toHaveAttribute("data-selected", "true");
    expect(rows[1]).toHaveClass("bg-brand-green-soft");
    expect(rows[0]).not.toHaveAttribute("data-selected");
  });
});

describe("admin wording", () => {
  it("one hall vocabulary in the admin: 'Quotation sent', 'New' amber as for orders", () => {
    expect(statusInfo("partyHall", "QUOTED").label).toBe("Quotation sent");
    expect(statusInfo("partyHall", "REQUESTED").tone).toBe(statusInfo("order", "PLACED").tone);
  });
});

// Phase 10: the overview is connected. "Not connected" is gone; what must still hold is that the page never
// shows a figure the API did not give it (see app/admin/dashboard-view.test.tsx for the full behaviour).
describe("Overview", () => {
  it("no longer says 'not connected', and a failed load shows an error instead of numbers", async () => {
    vi.spyOn(staffAuth, "me").mockResolvedValue(PREVIEW_STAFF.owner);
    vi.spyOn(adminReportApi, "dashboard").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    render(<AdminFrame><AdminHomePage /></AdminFrame>);
    expect(await screen.findByText("Today's figures could not be loaded", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByText("Dashboard figures are not connected yet")).toBeNull();
    expect(screen.getAllByText("Could not load")).toHaveLength(4);
    expect(document.querySelector("main")!.textContent).not.toMatch(/₹\s?\d|\b\d+ orders\b/);
    expect(screen.getByRole("link", { name: "Today's orders, open the orders board" })).toHaveAttribute("href", "/admin/orders");
    expect(screen.getByRole("link", { name: "Open party enquiries, open the party hall" })).toHaveAttribute("href", "/admin/party-hall");
  }, LIMIT);
});

const staff = (permissions: string[]): StaffProfile => ({ id: "u1", email: "m@caffino.test", displayName: "Manager", roles: ["MANAGER"], permissions } as unknown as StaffProfile);

describe("Table bookings board", () => {
  const row = (over: Partial<AdminBooking>): AdminBooking => ({
    bookingNumber: 7, status: "SEATED", source: "WALK_IN", startsAt: "2026-11-12T13:30:00Z", endsAt: "2026-11-12T14:30:00Z",
    guestName: "Asha Rao", guestPhone: "+919876543210", partySize: 4, seatingPreference: null, tables: ["T1"], occasion: null,
    specialRequest: "High chair please", requiresApproval: false, declinedReason: null, cancellationReason: null, timeline: [],
    allowedActions: ["COMPLETE", "NO_SHOW"], ...over,
  });
  const list = (bookings: AdminBooking[]): AdminBookingList => ({
    range: "today", from: "2026-11-12", to: "2026-11-12", onlineOpen: true, missing: [], counts: { bookings: bookings.length, awaitingApproval: 0, guests: 4 },
    bookings, capacity: { date: "2026-11-12", totalTables: 3, slots: [] }, bookableDates: ["2026-11-12"], seatingAreas: [],
  });

  it("Complete and No-show ask first; nothing is sent until confirmed", async () => {
    vi.spyOn(staffBookingApi, "list").mockResolvedValue(list([row({})]));
    const complete = vi.spyOn(staffBookingApi, "complete").mockResolvedValue(row({ status: "COMPLETED", allowedActions: [] }));
    const noShow = vi.spyOn(staffBookingApi, "noShow");
    renderWithProviders(<BookingsBoard staff={staff(["table_bookings.view", "table_bookings.manage"])} />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Complete" }, LOADED))[0]);
    const dialog = screen.getByRole("dialog", { name: "Complete booking #7?" });
    expect(complete).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Complete booking" }));
    await waitFor(() => expect(complete).toHaveBeenCalledWith(7), LOADED);
    await userEvent.click(screen.getAllByRole("button", { name: "No-show" })[0]);
    expect(screen.getByRole("dialog", { name: /as a no-show\?/ })).toBeInTheDocument();
    expect(noShow).not.toHaveBeenCalled();
  }, LIMIT);

  it("shows the guest clearly and the special request as a highlighted note", async () => {
    vi.spyOn(staffBookingApi, "list").mockResolvedValue(list([row({})]));
    renderWithProviders(<BookingsBoard staff={staff(["table_bookings.view"])} />);
    const req = (await screen.findAllByText("Request: High chair please", {}, LOADED))[0];
    expect(req).toHaveClass("bg-brand-gold-soft");
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers.slice(0, 3)).toEqual(["Time", "Guest", "Guests"]);
  }, LIMIT);
});

describe("Orders board", () => {
  it("Pause asks first", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [] });
    const set = vi.spyOn(kitchenApi, "setAccepting").mockResolvedValue({ acceptingOrders: false });
    renderWithProviders(<OrdersBoard staff={staff(["orders.view", "orders.pause"])} onAcceptingChange={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: /Pause new orders/ }, LOADED));
    const dialog = screen.getByRole("dialog", { name: "Pause new online orders?" });
    expect(set).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Pause new orders" }));
    await waitFor(() => expect(set).toHaveBeenCalledWith(false), LOADED);
  }, LIMIT);
});

describe("Payments panel", () => {
  const manager = staff(["payments.view", "payments.refund", "orders.view"]);
  const detail = (over: Partial<PaymentDetail> = {}): PaymentDetail => ({
    payment: { id: "p1", purpose: "ORDER", reference: "Order #7", orderNumber: 7, enquiryNumber: null, method: "RAZORPAY", status: "CAPTURED",
      amount: "160.00", amountRefunded: "0.00", providerOrderId: "order_T1", providerMethod: "upi", createdAt: "2026-11-12T10:00:00Z",
      capturedAt: "2026-11-12T10:01:00Z", attention: false },
    customerName: "Asha Rao", failureReason: null, refundable: "160.00", collectedBy: null, transactions: [], refunds: [],
    webhooks: [{ id: "w1", eventType: "payment.captured", status: "PROCESSED", receivedAt: "2026-11-12T10:01:00Z" }],
    allowedActions: ["RECHECK", "REFUND"], gatewayMode: "TEST", ...over,
  } as PaymentDetail);

  it("a failed refund is explained in plain words; Razorpay's detail and webhooks are behind disclosures", async () => {
    vi.spyOn(staffPaymentsApi, "get").mockResolvedValue(detail({
      refunds: [{ id: "r1", amount: "80.00", status: "FAILED", source: "STAFF", reason: "Customer request", providerRefundId: null, initiatedBy: "Mohan",
        submitAttempts: 1, failureReason: "invalid request sent", createdAt: "2026-11-12T15:29:07Z", processedAt: null,
        providerError: { httpStatus: 400, code: "BAD_REQUEST_ERROR", description: "invalid request sent", source: "business", step: "payment_initiation", reason: "input_validation_failed", field: "amount" } }] as PaymentDetail["refunds"],
    }));
    renderWithProviders(<PaymentPanel staff={manager} paymentId="p1" onChanged={() => {}} onClose={() => {}} />);
    expect(await screen.findByText(/Razorpay did not accept this refund/, {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText("Customer request").closest("span")).toHaveTextContent("Reason: Customer request");
    const tech = screen.getByText("Technical details").closest("details")!;
    expect(tech).not.toHaveAttribute("open");
    expect(within(tech).getByTestId("provider-error")).toHaveTextContent("BAD_REQUEST_ERROR");
    const hooks = screen.getByText(/Razorpay notifications \(1\)/).closest("details")!;
    expect(hooks).not.toHaveAttribute("open");
  }, LIMIT);
});
