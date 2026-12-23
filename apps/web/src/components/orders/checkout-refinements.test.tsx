import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutView } from "@/app/checkout/CheckoutView";
import { QuantitySelector } from "@/components/food/QuantitySelector";
import { customerApi } from "@/lib/customer-api";
import { cartStore, type CartLine } from "@/lib/cart";
import { orderingApi, type Charges, type OrderingOptions, type Quote } from "@/lib/orders";
import { renderWithProviders } from "@/test/render";
import { MethodCards } from "./MethodCards";
import { customerFailureReason } from "./OnlinePaymentPanel";

// Phase 9.5 Step 4: ordering and checkout refinements (presentation only; API calls are mocked).

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/checkout" }));
vi.mock("@/hooks/useSiteData", () => ({
  useCustomerSession: () => ({ status: "signed-in", name: "Asha" }),
  useRestaurant: () => null,
}));

const line: Omit<CartLine, "key"> = {
  menuItemId: "item-1", portionId: null, addOnIds: [], quantity: 2, note: null,
  name: "Test Thali", slug: "test-thali", dietType: "VEG", imageUrl: null, portionName: null, addOnNames: [], unitPrice: "200.00",
};
const charges: Charges = {
  subtotal: "400.00", discountAmount: "0.00", taxRatePercent: null, taxIncluded: false, taxAmount: "0.00",
  taxIncludedAmount: null, packagingConfigured: false, packagingAmount: "0.00", total: "400.00", currency: "INR",
};
const quote: Quote = {
  lines: [{ index: 0, menuItemId: "item-1", slug: "test-thali", name: "Test Thali", dietType: "VEG", imageUrl: null, portionId: null, portionName: null,
    addOnIds: [], addOnNames: [], quantity: 2, unitPrice: "200.00", lineTotal: "400.00", note: null, issue: null, issueMessage: null }],
  itemCount: 2, charges, coupon: null, couponError: null, couponErrorCode: null, issues: [], checkoutReady: true,
};
const options = (over: Partial<OrderingOptions> = {}): OrderingOptions => ({
  acceptingOrders: true, openNow: true, closedReason: null,
  pickupMethods: [
    { code: "SELF_PICKUP", label: "Self pickup", available: true, note: null },
    { code: "DRIVE_IN", label: "Drive-in", available: true, note: null },
  ],
  paymentMethods: [
    { code: "ONLINE", label: "Pay online", available: false, note: null },
    { code: "PAY_AT_PICKUP", label: "Pay at pickup", available: true, note: null },
  ],
  asapMinutes: 20, schedulingAvailable: false, slots: [], minOrderAmount: null, taxRatePercent: null, taxIncluded: null,
  packagingChargeType: null, packagingChargeValue: null, currency: "INR", ...over,
});

beforeEach(() => {
  localStorage.clear();
  cartStore.clear();
  vi.restoreAllMocks();
});

async function renderCheckout(over: Partial<OrderingOptions> = {}, fullName: string | null = null) {
  act(() => { cartStore.add(line); });
  vi.spyOn(customerApi, "profile").mockResolvedValue({ id: "c1", phone: "+919876543210", fullName, email: null, vehicleNumber: null, vehicleDescription: null, memberSince: "2026-11-01" });
  vi.spyOn(orderingApi, "quote").mockResolvedValue(quote);
  vi.spyOn(orderingApi, "options").mockResolvedValue(options(over));
  const place = vi.spyOn(orderingApi, "place");
  renderWithProviders(<CheckoutView />);
  await screen.findByRole("heading", { name: /Contact details/ });
  await waitFor(() => expect(screen.getAllByText("₹400").length).toBeGreaterThan(0));
  return { place };
}

describe("checkout", () => {
  it("shows the verified number as text with a Verified badge (not an empty-looking disabled input)", async () => {
    await renderCheckout();
    expect(screen.queryByRole("textbox", { name: "Mobile number" })).toBeNull();
    const row = screen.getByText("98765 43210", { exact: false }).closest("p")!;
    expect(within(row).getByText("Verified")).toBeInTheDocument();
  });

  it("marks steps complete as they are filled in (progress at a glance)", async () => {
    await renderCheckout();
    expect(screen.getByRole("heading", { name: "Contact details" })).toBeInTheDocument(); // no name yet
    await userEvent.type(screen.getByRole("textbox", { name: /Full name/ }), "Asha Rao");
    // (the "(complete)" suffix is screen-reader text; name computation may drop the space before it)
    expect(screen.getByRole("heading", { name: /^Contact details\s*\(complete\)$/ })).toBeInTheDocument();
    // Self pickup is preselected, and so is ASAP and a payment method.
    expect(screen.getByRole("heading", { name: /^Pickup method\s*\(complete\)$/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /Drive-in/ }));
    expect(screen.getByRole("heading", { name: "Pickup method" })).toBeInTheDocument(); // vehicle number still missing
  });

  it("a failed Place Order focuses the first problem, keeps what was typed and does not submit", async () => {
    const { place } = await renderCheckout();
    await userEvent.click(screen.getByRole("radio", { name: /Drive-in/ }));
    await userEvent.type(screen.getByRole("textbox", { name: /Car colour/ }), "White hatchback");
    await userEvent.click(screen.getAllByRole("button", { name: /Place Order/ })[0]);
    const name = screen.getByRole("textbox", { name: /Full name/ });
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(/Please enter your name/);
    expect(screen.getByRole("textbox", { name: /Vehicle number/ })).toHaveAccessibleDescription(/vehicle number/);
    expect(screen.getByRole("textbox", { name: /Car colour/ })).toHaveValue("White hatchback");
    expect(place).not.toHaveBeenCalled();
  });

  it("while ordering is closed, says why next to Place Order (and the button is disabled)", async () => {
    await renderCheckout({ acceptingOrders: false, closedReason: "We're not taking online orders right now." });
    const buttons = screen.getAllByRole("button", { name: /Place Order/ });
    for (const b of buttons) {
      expect(b).toBeDisabled();
      expect(b).toHaveAccessibleDescription("We're not taking online orders right now.");
    }
  });
});

describe("cart controls", () => {
  it("quantity buttons keep their designed size but get a 44px touch area", () => {
    render(<QuantitySelector value={2} onChange={() => {}} label="Quantity of Thali" />);
    const minus = screen.getByRole("button", { name: "Decrease quantity of thali" });
    expect(minus).toHaveClass("size-8", "after:-inset-1.5"); // 32 + 2×6 = 44
    render(<QuantitySelector value={2} onChange={() => {}} label="Small" size="sm" />);
    expect(screen.getByRole("button", { name: "Increase small" })).toHaveClass("size-6", "after:-inset-2.5"); // 24 + 2×10 = 44
  });

  it("selected payment / pickup cards do not change border width (no layout shift)", () => {
    render(<MethodCards name="p" legend="Payment" value="A" onChange={() => {}} options={[{ value: "A", label: "Cash", icon: null }, { value: "B", label: "Online", icon: null }]} />);
    const selected = screen.getByRole("radio", { name: /Cash/ }).closest("label")!;
    expect(selected.className).toContain("ring-inset");
    expect(selected.className).not.toContain("border-2");
  });
});

describe("payment failure wording", () => {
  it("shows Razorpay's reason only when it is plain language", () => {
    expect(customerFailureReason("Payment declined by the bank (test)")).toBe("Payment declined by the bank (test)");
    expect(customerFailureReason("BAD_REQUEST_ERROR: invalid request sent")).toBe("The payment was not completed.");
    expect(customerFailureReason("payment pay_TzIXdqXWIm0Cxs failed")).toBe("The payment was not completed.");
    expect(customerFailureReason("{\"field\":\"amount\"}")).toBe("The payment was not completed.");
    expect(customerFailureReason(null)).toBeNull();
  });
});
