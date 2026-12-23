import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CartView } from "@/app/cart/CartView";
import { cartStore, lineKey, toInput, type CartLine } from "@/lib/cart";
import { orderingApi, type Charges, type Quote } from "@/lib/orders";
import { renderWithProviders } from "@/test/render";
import { ChargesList } from "./ChargesList";
import { MethodCards } from "./MethodCards";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/cart" }));
vi.mock("@/hooks/useSiteData", () => ({
  useCustomerSession: () => ({ status: "signed-out", name: null }),
  useRestaurant: () => null,
}));

const line = (over: Partial<CartLine> = {}): Omit<CartLine, "key"> => ({
  menuItemId: "item-1", portionId: null, addOnIds: [], quantity: 1, note: null,
  name: "Test Thali", slug: "test-thali", dietType: "VEG", imageUrl: null, portionName: null, addOnNames: [], unitPrice: "200.00",
  ...over,
});

const charges = (over: Partial<Charges> = {}): Charges => ({
  subtotal: "400.00", discountAmount: "0.00", taxRatePercent: null, taxIncluded: false, taxAmount: "0.00",
  taxIncludedAmount: null, packagingConfigured: false, packagingAmount: "0.00", total: "400.00", currency: "INR", ...over,
});

beforeEach(() => {
  localStorage.clear();
  cartStore.clear();
  vi.restoreAllMocks();
});

describe("cart store", () => {
  it("adds, merges identical lines, updates quantity and removes", () => {
    cartStore.add(line());
    cartStore.add(line({ quantity: 2 }));
    cartStore.add(line({ portionId: "large", portionName: "Large" }));
    let s = cartStore.get();
    expect(s.lines).toHaveLength(2);
    expect(s.lines[0].quantity).toBe(3);

    cartStore.setQuantity(s.lines[0].key, 5);
    expect(cartStore.get().lines[0].quantity).toBe(5);
    cartStore.setQuantity(s.lines[0].key, 500);
    expect(cartStore.get().lines[0].quantity).toBe(99); // capped
    cartStore.setQuantity(s.lines[0].key, 0); // zero removes
    s = cartStore.get();
    expect(s.lines).toHaveLength(1);
    cartStore.remove(s.lines[0].key);
    expect(cartStore.get().lines).toHaveLength(0);
  });

  it("survives a reload through localStorage and stores no personal or payment data", () => {
    cartStore.add(line({ note: "Less spicy" }));
    cartStore.setFulfilment("DRIVE_IN");
    const raw = localStorage.getItem("cg-cart")!;
    expect(raw).toContain("item-1");
    expect(raw).not.toMatch(/phone|email|card|upi|session|token|name\":\"Asha/i);
    const parsed = JSON.parse(raw);
    expect(parsed.fulfilment).toBe("DRIVE_IN");
    expect(Object.keys(parsed).sort()).toEqual(["couponCode", "fulfilment", "lines"]);
  });

  it("sends only ids, quantity and note to the server, never a price", () => {
    cartStore.add(line({ addOnIds: ["b", "a"], note: " Extra hot " }));
    const input = toInput(cartStore.get().lines[0]);
    expect(input).toEqual({ menuItemId: "item-1", portionId: null, addOnIds: ["b", "a"], quantity: 1, note: " Extra hot " });
    expect(JSON.stringify(input)).not.toContain("200.00");
    expect(lineKey({ menuItemId: "x", portionId: null, addOnIds: ["b", "a"], note: "Hot" })).toBe(lineKey({ menuItemId: "x", portionId: null, addOnIds: ["a", "b"], note: " hot " }));
  });
});

describe("bill and option cards", () => {
  it("shows tax and packaging only when configured; inclusive GST is informational", () => {
    const { rerender } = renderWithProviders(<ChargesList charges={charges()} />);
    expect(screen.queryByText(/GST/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Packaging/)).not.toBeInTheDocument();
    expect(screen.getByTestId("total-payable")).toHaveTextContent("₹400");

    rerender(<ChargesList charges={charges({ taxRatePercent: "5.00", taxAmount: "20.00", packagingConfigured: true, packagingAmount: "10.00", discountAmount: "50.00", total: "380.00" })} couponCode="SAVE50" />);
    expect(screen.getByText("Taxes (GST 5%)")).toBeInTheDocument();
    expect(screen.getByText("Packaging charges")).toBeInTheDocument();
    expect(screen.getByText("Coupon discount (SAVE50)")).toBeInTheDocument();
    expect(screen.getByTestId("total-payable")).toHaveTextContent("₹380");

    rerender(<ChargesList charges={charges({ taxRatePercent: "5.00", taxIncluded: true, taxIncludedAmount: "19.05" })} />);
    expect(screen.getByText("Includes GST 5%")).toBeInTheDocument();
    expect(screen.queryByText(/Taxes \(GST/)).not.toBeInTheDocument();
  });

  it("delivery is shown as coming soon and cannot be chosen", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <MethodCards name="m" legend="How will you collect?" value="SELF_PICKUP" onChange={onChange}
        options={[{ value: "SELF_PICKUP", label: "Self pickup", icon: null }, { value: "DRIVE_IN", label: "Drive-in pickup", icon: null },
          { value: "DELIVERY", label: "Delivery", note: "Coming soon", icon: null, disabled: true }]} />,
    );
    expect(screen.getByRole("radio", { name: /Delivery/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: /Drive-in/ }));
    expect(onChange).toHaveBeenCalledWith("DRIVE_IN");
  });
});

describe("cart page", () => {
  it("shows the empty cart", async () => {
    renderWithProviders(<CartView />);
    expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
  });

  it("prices from the server and blocks checkout until unavailable dishes are removed", async () => {
    act(() => {
      cartStore.add(line({ quantity: 2 }));
      cartStore.add(line({ menuItemId: "item-2", name: "Sold Out Dish", slug: "sold-out" }));
    });
    const quote: Quote = {
      lines: [
        { index: 0, menuItemId: "item-1", slug: "test-thali", name: "Test Thali", dietType: "VEG", imageUrl: null, portionId: null, portionName: null,
          addOnIds: [], addOnNames: [], quantity: 2, unitPrice: "210.00", lineTotal: "420.00", note: null, issue: null, issueMessage: null },
        { index: 1, menuItemId: "item-2", slug: "sold-out", name: "Sold Out Dish", dietType: "VEG", imageUrl: null, portionId: null, portionName: null,
          addOnIds: [], addOnNames: [], quantity: 1, unitPrice: null, lineTotal: null, note: null, issue: "ITEM_UNAVAILABLE",
          issueMessage: "Sold Out Dish is not available right now. Please remove it to continue." },
      ],
      itemCount: 2, charges: charges({ subtotal: "420.00", total: "420.00" }), coupon: null, couponError: null, couponErrorCode: null,
      issues: [{ code: "ITEM_UNAVAILABLE", message: "…", lineIndex: 1 }], checkoutReady: false,
    };
    const spy = vi.spyOn(orderingApi, "quote").mockResolvedValue(quote);
    renderWithProviders(<CartView />);

    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0][0]).toEqual([
      { menuItemId: "item-1", portionId: null, addOnIds: [], quantity: 2, note: null },
      { menuItemId: "item-2", portionId: null, addOnIds: [], quantity: 1, note: null },
    ]);
    expect(await screen.findByText("Please update your cart to continue.")).toBeInTheDocument();
    for (const b of screen.getAllByRole("button", { name: "Proceed to Checkout" })) expect(b).toBeDisabled();
    expect(screen.getAllByText("₹420").length).toBeGreaterThan(0); // server price, not the stored hint

    spy.mockResolvedValue({ ...quote, lines: [quote.lines[0]], issues: [], checkoutReady: true });
    await userEvent.click(screen.getByRole("button", { name: "Remove unavailable items" }));
    await waitFor(() => expect(cartStore.get().lines).toHaveLength(1));
    await waitFor(() => {
      for (const b of screen.getAllByRole("button", { name: "Proceed to Checkout" })) expect(b).toBeEnabled();
    });
  });
});
