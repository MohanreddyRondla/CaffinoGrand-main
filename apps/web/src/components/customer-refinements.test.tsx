import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { OrderTrackingView } from "@/app/orders/[orderNumber]/OrderTrackingView";
import { TimeSlotPicker } from "@/components/booking/TimeSlotPicker";
import { CouponField } from "@/components/orders/CouponField";
import { BrandPlaceholder } from "@/components/ui/BrandPlaceholder";
import { CountBadge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { orderingApi, type CustomerOrder, type TimelineStep } from "@/lib/orders";
import { statusInfo } from "@/lib/status";
import { renderWithProviders } from "@/test/render";

// Phase 9.5 Step 3: customer website refinements.

vi.mock("@/hooks/useSiteData", () => ({
  useRestaurant: () => null,
  useCustomerSession: () => ({ status: "signed-in", name: "Asha" }),
}));
vi.mock("@/lib/realtime", () => ({ useOrderUpdates: () => undefined }));

describe("customer status wording", () => {
  it("customers never see the staff pipeline words", () => {
    expect(statusInfo("tableBooking", "PENDING_APPROVAL", "customer").label).toBe("Pending review");
    expect(statusInfo("tableBooking", "NO_SHOW", "customer").label).toBe("Not attended");
    expect(statusInfo("tableBooking", "NO_SHOW").label).toBe("No-show"); // admin unchanged
    expect(statusInfo("tableBooking", "PENDING_APPROVAL").label).toBe("Approval"); // admin unchanged
    expect(statusInfo("partyHall", "REJECTED", "customer").label).toBe("Closed");
    expect(statusInfo("partyHall", "EXPIRED", "customer").label).toBe("Closed");
    expect(statusInfo("partyHall", "REQUESTED", "customer").label).toBe("Enquiry received");
    expect(statusInfo("partyHall", "QUOTED", "customer").label).toBe("Quotation sent");
    expect(statusInfo("partyHall", "REJECTED").label).toBe("Lost"); // admin unchanged
  });

  it("an order status reads the same on tracking and in the account list", () => {
    expect(statusInfo("order", "REJECTED", "customer").label).toBe("Declined");
    expect(statusInfo("order", "READY", "customer").label).toBe("Ready for pickup");
    expect(statusInfo("order", "PREPARING", "customer").tone).toBe("warning");
    render(<StatusBadge kind="partyHall" status="EXPIRED" audience="customer" />);
    expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(screen.queryByText("Lost")).toBeNull();
  });
});

describe("CountBadge / CouponField / BrandPlaceholder", () => {
  it("shows no badge for an empty cart", () => {
    const { container } = render(<CountBadge count={0} label="items" />);
    expect(container).toBeEmptyDOMElement();
    render(<CountBadge count={3} label="items" />);
    expect(screen.getByLabelText("3 items")).toHaveTextContent("3");
  });

  it("two coupon fields on one page get different ids, and the error is linked", () => {
    render(
      <>
        <CouponField applied={null} error="Code expired" onApply={() => {}} onRemove={() => {}} />
        <CouponField applied={null} error="Code expired" onApply={() => {}} onRemove={() => {}} />
      </>,
    );
    const inputs = screen.getAllByLabelText("Coupon code");
    expect(inputs).toHaveLength(2);
    expect(inputs[0].id).not.toBe(inputs[1].id);
    expect(inputs[0]).toHaveAccessibleDescription("Code expired");
    expect(inputs[1]).toHaveAccessibleDescription("Code expired");
  });

  it("the branded placeholder is decorative unless labelled, and never claims to be a photo", () => {
    const { container } = render(<BrandPlaceholder caption="Signature dish photo coming soon" />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Signature dish photo coming soon")).toBeInTheDocument();
    render(<BrandPlaceholder label="Map (coming soon)" />);
    expect(screen.getByRole("img", { name: "Map (coming soon)" })).toBeInTheDocument();
  });
});

describe("time slots keyboard", () => {
  function Slots() {
    const [value, setValue] = useState<string | null>(null);
    return (
      <TimeSlotPicker
        value={value}
        onChange={setValue}
        slots={[
          { value: "a", label: "7:00 PM", status: "AVAILABLE" },
          { value: "b", label: "8:00 PM", status: "FULL" },
          { value: "c", label: "9:00 PM", status: "NEEDS_APPROVAL" },
        ]}
      />
    );
  }

  it("has one Tab stop; arrow keys skip full slots and choose", async () => {
    const user = userEvent.setup();
    render(<Slots />);
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    await user.tab();
    expect(radios[0]).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(radios[2]).toHaveFocus();
    expect(radios[2]).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Home}");
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
  });
});

const step = (key: string, state: TimelineStep["state"], label = key): TimelineStep => ({ key, label, state, at: null });
const order = (over: Partial<CustomerOrder> = {}): CustomerOrder => ({
  orderNumber: 12, status: "PREPARING", paymentStatus: "UNPAID", paymentMethod: "PAY_AT_PICKUP", fulfilmentType: "DRIVE_IN",
  customerName: "Asha Rao", items: [], couponCode: null, kitchenNote: null, placedAt: null, scheduledFor: null,
  charges: { subtotal: "160.00", discountAmount: "0.00", taxRatePercent: null, taxIncluded: false, taxAmount: "0.00", taxIncludedAmount: null, packagingConfigured: false, packagingAmount: "0.00", total: "160.00", currency: "INR" },
  estimatedReadyAt: null, cancelledAt: null, cancellationReason: null,
  pickup: { method: "DRIVE_IN", vehicleType: "CAR", vehicleNumber: "TS 02 AB 1234", vehicleDescription: null, slotStart: null, slotEnd: null, customerArrivedAt: null, handedOverAt: null, handedOverBy: null },
  timeline: [step("PLACED", "DONE", "Placed"), step("PREPARING", "CURRENT", "Preparing"), step("READY", "PENDING", "Ready")],
  handoverCode: "4821", canCancel: false, canNotifyArrival: false, online: null, ...over,
} as CustomerOrder);

describe("order tracking", () => {
  it("while preparing: the arrival hint is shown, the pickup code follows the status", async () => {
    vi.spyOn(orderingApi, "order").mockResolvedValue(order());
    renderWithProviders(<OrderTrackingView orderNumber={12} />);
    const status = await screen.findByRole("heading", { name: "Order status" });
    expect(screen.getAllByText(/Enabled when your order is ready|is enabled when your order is ready/).length).toBeGreaterThan(0);
    const code = screen.getByTestId("pickup-code");
    // Code card comes after the status card while the food is being prepared.
    expect(status.compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("when ready: the pickup code comes first and the Ready step shows as reached", async () => {
    vi.spyOn(orderingApi, "order").mockResolvedValue(order({
      status: "READY", canNotifyArrival: true,
      timeline: [step("PLACED", "DONE", "Placed"), step("PREPARING", "DONE", "Preparing"), step("READY", "CURRENT", "Ready")],
    }));
    renderWithProviders(<OrderTrackingView orderNumber={12} />);
    const status = await screen.findByRole("heading", { name: "Order status" });
    const code = screen.getByTestId("pickup-code");
    expect(code.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Now")).toBeInTheDocument();
    expect(screen.queryByText("In progress")).toBeNull();
    expect(screen.queryByText(/Enabled when your order is ready/)).toBeNull();
    expect(screen.getAllByRole("button", { name: /I've arrived/ })[0]).toBeEnabled();
  });

  it("after arrival: a success state with the time, no stale hint, no disabled button", async () => {
    vi.spyOn(orderingApi, "order").mockResolvedValue(order({
      status: "READY",
      pickup: { method: "DRIVE_IN", vehicleType: "CAR", vehicleNumber: "TS 02 AB 1234", vehicleDescription: null, slotStart: null, slotEnd: null, customerArrivedAt: "2026-11-13T13:12:00Z", handedOverAt: null, handedOverBy: null },
      timeline: [step("READY", "CURRENT", "Ready")],
    }));
    renderWithProviders(<OrderTrackingView orderNumber={12} />);
    const noted = await screen.findAllByText(/Arrival noted/);
    expect(noted[0].closest("[role=status]")).toHaveClass("bg-success-bg");
    expect(screen.queryByRole("button", { name: /Arrival noted|I've arrived/ })).toBeNull();
    expect(screen.queryByText(/Enabled when your order is ready/)).toBeNull();
  });

  it("payment failed: amber hero with a clear headline, not the green 'waiting' state", async () => {
    vi.spyOn(orderingApi, "order").mockResolvedValue(order({
      status: "PENDING_PAYMENT", paymentMethod: "ONLINE", fulfilmentType: "SELF_PICKUP", pickup: null, handoverCode: null,
      online: { state: "FAILED", canPay: true, payBy: "2026-11-13T13:30:00Z", failureReason: "Bank declined the payment.", method: null, testMode: true, refunds: [] },
    }));
    renderWithProviders(<OrderTrackingView orderNumber={12} />);
    const h1 = await screen.findByRole("heading", { level: 1, name: "Payment didn't go through" });
    expect(h1.closest("section")).toHaveClass("bg-warning-bg");
    const statusCard = screen.getByRole("heading", { name: "Order status" }).closest("section")!;
    expect(within(statusCard).getByText("Awaiting payment")).toBeInTheDocument();
  });
});

describe("mobile sticky bars", () => {
  it("order tracking's bar is marked so the WhatsApp button moves above it", async () => {
    vi.spyOn(orderingApi, "order").mockResolvedValue(order({ status: "READY", canNotifyArrival: true }));
    renderWithProviders(<OrderTrackingView orderNumber={12} />);
    await screen.findByRole("heading", { name: "Order status" });
    const bar = document.querySelector<HTMLElement>("[data-sticky-actions]");
    expect(bar).not.toBeNull();
    expect(bar).toHaveClass("pb-safe-bar");
    expect(within(bar!).getByRole("button", { name: /I've arrived/ })).toBeInTheDocument();
    fireEvent.click(within(bar!).getByRole("button", { name: /I've arrived/ }));
  });
});
