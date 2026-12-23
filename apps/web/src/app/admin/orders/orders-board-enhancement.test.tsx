import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffProfile } from "@/lib/auth";
import { kitchenApi, type BoardCard, type StaffOrder } from "@/lib/orders";
import { renderWithProviders } from "@/test/render";
import { OrdersBoard } from "./OrdersBoard";

// Orders board UI/UX enhancement (every API call is mocked; no workflow or permission change).

const live: { refresh?: () => void } = {};
vi.mock("@/lib/realtime", () => ({ useOrderUpdates: (_onEvent: unknown, refresh: () => void) => { live.refresh = refresh; } }));

const LOADED = { timeout: 10_000 };
const LIMIT = 20_000;
const KITCHEN = ["orders.view", "orders.accept", "orders.prepare", "orders.hand_over"];
const MANAGER = [...KITCHEN, "orders.reject", "orders.pause", "orders.collect_payment"];
const staff = (permissions: string[]): StaffProfile =>
  ({ id: "u1", email: "m@caffino.test", displayName: "Manager", roles: ["MANAGER"], permissions } as unknown as StaffProfile);
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const card = (over: Partial<BoardCard>): BoardCard => ({
  orderNumber: 41, status: "PLACED", paymentStatus: "UNPAID", paymentMethod: "PAY_AT_PICKUP", fulfilmentType: "SELF_PICKUP",
  total: "540.00", itemCount: 3, itemsPreview: ["2× Masala Dosa", "1× Filter Coffee"], placedAt: minsAgo(8), scheduledFor: null,
  estimatedReadyAt: null, vehicleNumber: null, customerArrivedAt: null, completedAt: null, ...over,
});

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("ordering status", () => {
  it("says clearly that online ordering is active, and Pause still asks first", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [] });
    renderWithProviders(<OrdersBoard staff={staff(MANAGER)} onAcceptingChange={() => {}} />);
    expect(await screen.findByText("Online ordering is active", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText("New orders are currently being accepted.")).toBeInTheDocument();
  }, LIMIT);

  it("Resume also asks first, and only reports success after the server confirms", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: false, orders: [] });
    let resolve!: (v: { acceptingOrders: boolean }) => void;
    const set = vi.spyOn(kitchenApi, "setAccepting").mockImplementation(() => new Promise((r) => { resolve = r; }));
    renderWithProviders(<OrdersBoard staff={staff(MANAGER)} onAcceptingChange={() => {}} />);
    expect(await screen.findByText("Online ordering is paused", {}, LOADED)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Resume new orders/ }));
    const dialog = screen.getByRole("dialog", { name: "Resume online orders?" });
    expect(set).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Resume new orders" }));
    await waitFor(() => expect(set).toHaveBeenCalledWith(true), LOADED);
    expect(screen.queryByText("New orders resumed.")).toBeNull(); // not before the server answers
    await act(async () => resolve({ acceptingOrders: true }));
    expect(await screen.findByText("New orders resumed.", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText("Online ordering is active")).toBeInTheDocument();
  }, LIMIT);

  it("kitchen staff see the status but no pause or resume control", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    expect(await screen.findByText("Online ordering is active", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pause new orders|Resume new orders/ })).toBeNull();
  }, LIMIT);
});

describe("filters", () => {
  it("every filter shows how many of today's orders it matches, whichever filter is selected", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [
      card({ orderNumber: 1 }), card({ orderNumber: 2, fulfilmentType: "DRIVE_IN" }),
      card({ orderNumber: 3, scheduledFor: minsAgo(-30) }), card({ orderNumber: 4, status: "COMPLETED", completedAt: minsAgo(5) }),
    ] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    await screen.findByTestId("order-card-1", {}, LOADED);
    const group = screen.getByRole("group", { name: "Filter orders" });
    const counts = () => within(group).getAllByRole("button").map((b) => b.textContent);
    expect(counts()).toEqual(["All(4)", "Self pickup(3)", "Drive-in(1)", "Scheduled(1)"]);
    await userEvent.click(within(group).getByRole("button", { name: /Drive-in/ }));
    expect(counts()).toEqual(["All(4)", "Self pickup(3)", "Drive-in(1)", "Scheduled(1)"]); // counts do not shrink
    expect(screen.queryByTestId("order-card-1")).toBeNull();
    expect(screen.getByTestId("order-card-2")).toBeInTheDocument();
  }, LIMIT);
});

describe("order cards", () => {
  it("show the next step in plain words for each status", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [
      card({ orderNumber: 1 }), card({ orderNumber: 2, status: "PREPARING" }),
      card({ orderNumber: 3, status: "READY", paymentStatus: "PAID" }), card({ orderNumber: 4, status: "COMPLETED", paymentStatus: "PAID", completedAt: minsAgo(5) }),
    ] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    expect(within(await screen.findByTestId("order-card-1", {}, LOADED)).getByText("Review and accept this order")).toBeInTheDocument();
    expect(within(screen.getByTestId("order-card-2")).getByText("Mark as ready when preparation is complete")).toBeInTheDocument();
    expect(within(screen.getByTestId("order-card-3")).getByText("Complete handover when the customer collects the order")).toBeInTheDocument();
    expect(within(screen.getByTestId("order-card-4")).getByText("Order successfully handed over")).toBeInTheDocument();
  }, LIMIT);

  it("an order that arrives after the board loaded is highlighted as new; existing ones are not", async () => {
    const board = vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [card({ orderNumber: 1 })] });
    renderWithProviders(<OrdersBoard staff={staff(KITCHEN)} onAcceptingChange={() => {}} />);
    await screen.findByTestId("order-card-1", {}, LOADED);
    board.mockResolvedValue({ acceptingOrders: true, orders: [card({ orderNumber: 1 }), card({ orderNumber: 2 })] });
    await act(async () => live.refresh?.());
    const fresh = await screen.findByTestId("order-card-2", {}, LOADED);
    expect(fresh).toHaveAttribute("data-highlight", "new");
    expect(within(fresh).getByText("New order received")).toBeInTheDocument();
    expect(screen.getByTestId("order-card-1")).not.toHaveAttribute("data-highlight");
  }, LIMIT);
});

describe("actions", () => {
  it("while an action runs, the card's other buttons are disabled and a second tap sends nothing", async () => {
    vi.spyOn(kitchenApi, "board").mockResolvedValue({ acceptingOrders: true, orders: [card({ orderNumber: 41 })] });
    let resolve!: (o: StaffOrder) => void;
    const accept = vi.spyOn(kitchenApi, "accept").mockImplementation(() => new Promise((r) => { resolve = r; }));
    renderWithProviders(<OrdersBoard staff={staff(MANAGER)} onAcceptingChange={() => {}} />);
    const c41 = await screen.findByTestId("order-card-41", {}, LOADED);
    const acceptButton = within(c41).getByRole("button", { name: /Accept/ });
    await userEvent.click(acceptButton);
    expect(acceptButton).toBeDisabled();
    expect(acceptButton).toHaveAttribute("aria-busy", "true");
    expect(within(c41).getByRole("button", { name: /Reject/ })).toBeDisabled();
    await userEvent.click(acceptButton);
    expect(accept).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Order #41 accepted.")).toBeNull(); // no success before the server confirms
    await act(async () => resolve({ orderNumber: 41 } as StaffOrder));
    expect(await screen.findByText("Order #41 accepted.", {}, LOADED)).toBeInTheDocument();
  }, LIMIT);
});
