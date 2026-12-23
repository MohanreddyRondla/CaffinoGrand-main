import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffProfile } from "@/lib/auth";
import { kitchenApi, type BoardCard } from "@/lib/orders";
import { renderWithProviders } from "@/test/render";
import { OrdersBoard, orderAge } from "./OrdersBoard";

// Phase 9.5 Step 7: kitchen board presentation (every API call is mocked; no workflow change).

// Keeps the board refresh callback so a test can trigger the next refresh.
const live: { refresh?: () => void } = {};
vi.mock("@/lib/realtime", () => ({ useOrderUpdates: (_onEvent: unknown, refresh: () => void) => { live.refresh = refresh; } }));

const LOADED = { timeout: 10_000 };
const LIMIT = 20_000;
const KITCHEN = ["orders.view", "orders.accept", "orders.prepare", "orders.hand_over"];
const MANAGER = [...KITCHEN, "orders.reject", "orders.pause", "orders.collect_payment"];
const staff = (permissions: string[]): StaffProfile =>
  ({ id: "u1", email: "k@caffino.test", displayName: "Kitchen", roles: ["KITCHEN_STAFF"], permissions } as unknown as StaffProfile);

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const card = (over: Partial<BoardCard>): BoardCard => ({
  orderNumber: 41, status: "PLACED", paymentStatus: "UNPAID", paymentMethod: "PAY_AT_PICKUP", fulfilmentType: "SELF_PICKUP",
  total: "540.00", itemCount: 3, itemsPreview: ["2× Masala Dosa", "1× Filter Coffee"], placedAt: minsAgo(8), scheduledFor: null,
  estimatedReadyAt: null, vehicleNumber: null, customerArrivedAt: null, completedAt: null, ...over,
});
const BOARD = [
  card({}),
  card({ orderNumber: 42, status: "ACCEPTED", itemCount: 9, itemsPreview: ["2× A", "2× B", "2× C", "1× Paneer Butter Masala with Garlic Naan and Extra Gravy"] }),
  card({ orderNumber: 43, status: "PREPARING" }),
  card({ orderNumber: 44, status: "READY", paymentStatus: "PAID", fulfilmentType: "DRIVE_IN", customerArrivedAt: minsAgo(1), vehicleNumber: "TS 02 AB 1234" }),
  card({ orderNumber: 45, status: "COMPLETED", paymentStatus: "PAID", completedAt: minsAgo(30) }),
];

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("orderAge", () => {
  it("is worked out from placedAt only", () => {
    const now = Date.parse("2026-11-13T10:00:00Z");
    expect(orderAge("2026-11-13T09:59:40Z", now)).toBe("just now");
    expect(orderAge("2026-11-13T09:52:00Z", now)).toBe("8 min ago");
    expect(orderAge("2026-11-13T08:45:00Z", now)).toBe("1 h 15 min ago");
  });
});

describe("Kitchen board", () => {
  it("cards show number, status, age, bold quantities and how many items are not listed", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: BOARD });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    const c41 = await screen.findByTestId("order-card-41", {}, LOADED);
    expect(within(c41).getByRole("heading", { level: 3, name: /#41/ })).toBeInTheDocument();
    expect(within(c41).getByText("New")).toBeInTheDocument();
    expect(within(c41).getByText("8 min ago")).toBeInTheDocument();
    const qty = within(c41).getByText("2×");
    expect(qty).toHaveClass("font-bold");
    expect(qty.closest("li")).toHaveClass("text-body-lg");
    expect(within(c41).getByText("Masala Dosa")).toBeInTheDocument();
    // Accepted and Preparing share a column but are told apart.
    expect(within(screen.getByTestId("order-card-42")).getByText("Accepted")).toBeInTheDocument();
    expect(within(screen.getByTestId("order-card-43")).getByText("Preparing")).toBeInTheDocument();
    // 9 items, 7 listed → "+ 2 more items".
    expect(within(screen.getByTestId("order-card-42")).getByText(/\+ 2 more items/)).toBeInTheDocument();
    // Picked-up cards show when, not an age.
    expect(within(screen.getByTestId("order-card-45")).getByText(/Picked up/, { selector: "p" })).toBeInTheDocument();
    expect(within(screen.getByTestId("order-card-45")).queryByText(/min ago/)).toBeNull();
    // Columns are headings, and the summary is announced.
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["New", "Preparing", "Ready for pickup", "Picked up"]);
    expect(screen.getByText("1 new, 2 preparing, 1 ready")).toBeInTheDocument();
  }, LIMIT);

  it("kitchen staff get only their existing actions, at 48px; no Reject, Pause or Collect", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [...BOARD, card({ orderNumber: 46, status: "READY", paymentStatus: "UNPAID" })] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    const accept = within(await screen.findByTestId("order-card-41", {}, LOADED)).getByRole("button", { name: /Accept/ });
    expect(accept).toHaveClass("h-12");
    expect(within(screen.getByTestId("order-card-42")).getByRole("button", { name: /Start preparing/ })).toBeInTheDocument();
    expect(within(screen.getByTestId("order-card-43")).getByRole("button", { name: /Mark ready/ })).toBeInTheDocument();
    expect(within(screen.getByTestId("order-card-44")).getByRole("button", { name: /Handed over/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reject/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Collect/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Pause new orders/ })).toBeNull();
    expect(within(screen.getByTestId("order-card-46")).getByText("Awaiting payment at the counter")).toBeInTheDocument();
  }, LIMIT);

  it("the hand-over dialog puts the cursor in the pickup-code field", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [BOARD[3]] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    await userEvent.click(within(await screen.findByTestId("order-card-44", {}, LOADED)).getByRole("button", { name: /Handed over/ }));
    await waitFor(() => expect(screen.getByLabelText(/Pickup code/)).toHaveFocus(), LOADED);
  }, LIMIT);

  it("managers keep Reject and Accept; the actions still call the same API", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [card({})] });
    const accept = vi.spyOn(kitchenApi, "accept").mockResolvedValue({ orderNumber: 41 } as never);
    renderWithProviders(<OrdersBoard staff={staff(MANAGER)} onAcceptingChange={() => {}} />);
    const c41 = await screen.findByTestId("order-card-41", {}, LOADED);
    expect(within(c41).getByRole("button", { name: /Reject/ })).toBeInTheDocument();
    await userEvent.click(within(c41).getByRole("button", { name: /Accept/ }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith(41), LOADED);
  }, LIMIT);

  it("empty columns say what is empty; mobile tabs are 44px and show counts", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    expect(await screen.findByText("You're all caught up! No new orders right now.", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText("Nothing in preparation at the moment.")).toBeInTheDocument();
    expect(screen.getByText("No orders waiting for pickup.")).toBeInTheDocument();
    const tabs = within(screen.getByRole("group", { name: "Order columns" })).getAllByRole("button");
    expect(tabs.map((t) => t.textContent)).toEqual(["New(0)", "Preparing(0)", "Ready(0)"]);
    tabs.forEach((t) => { expect(t).toHaveClass("h-11"); expect(t).not.toHaveClass("h-chip"); });
  }, LIMIT);

  it("a failed refresh keeps the last orders and says so, with a retry", async () => {
    const board = vi.spyOn(kitchenApi, "board").mockResolvedValueOnce({ acceptingOrders: true, orders: [card({})] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    await screen.findByTestId("order-card-41", {}, LOADED);
    board.mockRejectedValueOnce(new Error("Could not reach the server."));
    await act(async () => live.refresh?.()); // the next refresh fails
    const alert = await screen.findByRole("alert", {}, LOADED);
    expect(alert).toHaveTextContent("The board could not refresh");
    expect(alert).toHaveTextContent("Could not reach the server.");
    expect(screen.getByTestId("order-card-41")).toBeInTheDocument(); // last orders still shown
    board.mockResolvedValue({ acceptingOrders: true, orders: [card({})] });
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByText("The board could not refresh")).toBeNull(), LOADED);
  }, LIMIT);
});
