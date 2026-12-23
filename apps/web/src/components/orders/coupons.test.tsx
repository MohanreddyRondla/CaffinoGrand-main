import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CouponsBoard } from "@/app/admin/coupons/CouponsBoard";
import { AvailableOffers } from "@/components/orders/AvailableOffers";
import { ChargesList } from "@/components/orders/ChargesList";
import { CouponField, couponFieldState } from "@/components/orders/CouponField";
import { ApiError } from "@/lib/api";
import { adminCouponApi, fromIstInput, redemptionsCsv, toIstInput, type AdminCoupon, type CouponList } from "@/lib/coupons";
import { orderingApi, type Charges, type CouponOffer, type Quote } from "@/lib/orders";
import { renderWithProviders } from "@/test/render";

/*
 * Coupons on both sides: what the customer sees in the cart (field states, the bill, available offers) and
 * the admin's Coupons & offers screen (totals, list, create with validation, disable, delete safeguards).
 * Every amount and every yes/no here is the server's; the tests feed it in and check it is shown faithfully.
 */
const LOADED = { timeout: 10_000 };
const TEST_LIMIT = 20_000;

const charges = (over: Partial<Charges> = {}): Charges => ({
  subtotal: "500.00", discountAmount: "0.00", taxRatePercent: null, taxIncluded: false, taxAmount: "0.00", taxIncludedAmount: null,
  packagingConfigured: false, packagingAmount: "0.00", total: "500.00", currency: "INR", ...over,
} as Charges);

const quote = (over: Partial<Quote> = {}): Quote => ({
  lines: [], itemCount: 2, charges: charges(), coupon: null, couponError: null, couponErrorCode: null, issues: [], checkoutReady: true, ...over,
});

const applied = quote({
  charges: charges({ discountAmount: "50.00", total: "450.00" }),
  coupon: { code: "WELCOME10", description: "10% off your order", discountAmount: "50.00", name: "Welcome offer", headline: "10% off, up to ₹150" },
});

beforeEach(() => { vi.restoreAllMocks(); });

describe("Cart coupon field", () => {
  it("sends the typed code in capitals when Apply is pressed, and not before", async () => {
    const onApply = vi.fn();
    renderWithProviders(<CouponField {...couponFieldState(null, quote(), false)} onApply={onApply} onRemove={() => {}} />);
    const apply = screen.getByRole("button", { name: "Apply" });
    expect(apply).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Coupon code"), "welcome10");
    expect(screen.getByLabelText("Coupon code")).toHaveValue("WELCOME10");
    expect(onApply).not.toHaveBeenCalled();
    await userEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith("WELCOME10");
  }, TEST_LIMIT);

  it("shows that the code is being checked until the server has answered for this cart", () => {
    // The last answer was for a cart without the code, so it says nothing about WELCOME10 yet.
    renderWithProviders(<CouponField {...couponFieldState("WELCOME10", quote(), true)} onApply={() => {}} onRemove={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking WELCOME10…");
    expect(screen.queryByText(/applied/)).toBeNull();
  });

  it("shows the applied coupon with what it gives, what it saves and a way to remove it", async () => {
    const onRemove = vi.fn();
    renderWithProviders(<CouponField {...couponFieldState("WELCOME10", applied, false)} onApply={() => {}} onRemove={onRemove} />);
    const box = screen.getByRole("status");
    expect(box).toHaveTextContent("WELCOME10 — 10% off, up to ₹150 applied");
    expect(within(box).getByText("You save ₹50")).toBeInTheDocument();
    expect(screen.queryByLabelText("Coupon code")).toBeNull();
    await userEvent.click(within(box).getByRole("button", { name: /Remove/ }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  }, TEST_LIMIT);

  it.each([
    ["COUPON_INVALID", "This coupon code is not valid."],
    ["COUPON_EXPIRED", "This coupon has expired."],
    ["COUPON_NOT_STARTED", "This coupon is not active yet."],
    ["COUPON_DISABLED", "This coupon is not available right now."],
    ["COUPON_MIN_ORDER", "Add items worth ₹300 or more to use this coupon."],
    ["COUPON_LIMIT_REACHED", "This coupon has been fully used."],
    ["COUPON_ALREADY_USED", "You have already used this coupon."],
    ["COUPON_NOT_APPLICABLE", "This coupon does not apply to the dishes in your cart."],
    ["COUPON_PICKUP_METHOD", "This coupon is for drive-in pickup orders only."],
  ])("says why a refused code was refused (%s) and lets it be removed", async (code, message) => {
    const onRemove = vi.fn();
    const refused = quote({ couponError: message, couponErrorCode: code, checkoutReady: false });
    renderWithProviders(<CouponField {...couponFieldState("WELCOME10", refused, false)} onApply={() => {}} onRemove={onRemove} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(`WELCOME10: ${message}`);
    expect(screen.getByLabelText("Coupon code")).toHaveAttribute("aria-invalid", "true");
    await userEvent.click(screen.getByRole("button", { name: /Remove/ }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  }, TEST_LIMIT);

  it("tells a guest the coupon is kept and checked when they log in, without calling it an error", () => {
    const guest = quote({ couponError: "Please log in to use a coupon.", couponErrorCode: "COUPON_LOGIN_REQUIRED", checkoutReady: false });
    renderWithProviders(<CouponField {...couponFieldState("WELCOME10", guest, false)} onApply={() => {}} onRemove={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("WELCOME10 saved. Log in at checkout to use this coupon.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not show a discount from an answer that was for a different code", () => {
    renderWithProviders(<CouponField {...couponFieldState("SAVE100", applied, true)} onApply={() => {}} onRemove={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking SAVE100…");
    expect(screen.queryByText(/You save/)).toBeNull();
  });
});

describe("Bill with a coupon", () => {
  it("lists the discount straight after the subtotal, named with the code, and the reduced total", () => {
    renderWithProviders(<ChargesList charges={charges({ discountAmount: "50.00", total: "472.50", taxRatePercent: "5.00", taxAmount: "22.50" })} couponCode="WELCOME10" />);
    const labels = screen.getAllByRole("term").map((t) => t.textContent);
    expect(labels).toEqual(["Subtotal", "Coupon discount (WELCOME10)", "Taxes (GST 5%)", "Total payable"]);
    expect(screen.getByText("– ₹50")).toBeInTheDocument();
    expect(screen.getByTestId("total-payable")).toHaveTextContent("₹472.50");
  });

  it("shows no discount row when nothing is taken off", () => {
    renderWithProviders(<ChargesList charges={charges()} />);
    expect(screen.queryByText(/Coupon discount/)).toBeNull();
    expect(screen.getByTestId("total-payable")).toHaveTextContent("₹500");
  });
});

describe("Available offers", () => {
  const offer = (over: Partial<CouponOffer> = {}): CouponOffer => ({
    code: "WELCOME10", name: "Welcome offer", description: "10% off your order", headline: "10% off", minOrderAmount: "500.00",
    cartSubtotal: "250.00", validUntil: "2026-11-30T18:29:00Z", pickupMethod: "BOTH", selectedDishesOnly: false,
    eligible: false, discountAmount: null, reasonCode: "COUPON_MIN_ORDER", reason: "Add items worth ₹500 or more to use this coupon.", ...over,
  });
  const lines = [{ menuItemId: "m1", quantity: 1 }];

  it("stays out of the way until asked, then shows conditions and progress to the minimum order", async () => {
    const offers = vi.spyOn(orderingApi, "offers").mockResolvedValue([offer()]);
    renderWithProviders(<AvailableOffers lines={lines} fulfilment="SELF_PICKUP" appliedCode={null} onApply={() => {}} />);
    const toggle = await screen.findByRole("button", { name: /View available offers \(1\)/ }, LOADED);
    expect(offers).toHaveBeenCalledWith(lines, "SELF_PICKUP");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("WELCOME10")).toBeNull();

    await userEvent.click(toggle);
    expect(screen.getByText("WELCOME10")).toBeInTheDocument();
    expect(screen.getByText("10% off your order")).toBeInTheDocument();
    expect(screen.getByText(/Minimum order ₹500 · Until 30 Nov/)).toBeInTheDocument();
    expect(screen.getByText("₹250 / ₹500")).toBeInTheDocument();
    expect(screen.getByText(/Add ₹250 more to use it\./)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "250");
    // Not eligible yet, so there is nothing to press.
    expect(screen.queryByRole("button", { name: "Apply WELCOME10" })).toBeNull();
  }, TEST_LIMIT);

  it("applies an eligible offer with one press and marks the applied one", async () => {
    vi.spyOn(orderingApi, "offers").mockResolvedValue([
      offer({ eligible: true, discountAmount: "50.00", reasonCode: null, reason: null, cartSubtotal: "500.00" }),
      offer({ code: "DRIVE20", name: null, description: null, headline: "₹20 off", minOrderAmount: null, validUntil: null, pickupMethod: "DRIVE_IN", eligible: true, discountAmount: "20.00", reasonCode: null, reason: null }),
    ]);
    const onApply = vi.fn();
    renderWithProviders(<AvailableOffers lines={lines} fulfilment="DRIVE_IN" appliedCode="DRIVE20" onApply={onApply} />);
    await userEvent.click(await screen.findByRole("button", { name: /View available offers \(2\)/ }, LOADED));
    expect(screen.getByText("Saves ₹50 on this cart")).toBeInTheDocument();
    expect(screen.getByText("Drive-in pickup only")).toBeInTheDocument();
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply DRIVE20" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Apply WELCOME10" }));
    expect(onApply).toHaveBeenCalledWith("WELCOME10");
  }, TEST_LIMIT);

  it("shows nothing at all when there are no offers or they cannot be loaded", async () => {
    const offers = vi.spyOn(orderingApi, "offers").mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "Something went wrong."));
    renderWithProviders(<AvailableOffers lines={lines} fulfilment="SELF_PICKUP" appliedCode={null} onApply={() => {}} />);
    await waitFor(() => expect(offers).toHaveBeenCalled(), LOADED);
    expect(screen.queryByRole("button", { name: /offers/i })).toBeNull();
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
  }, TEST_LIMIT);
});

describe("Admin: Coupons & offers", () => {
  const coupon = (over: Partial<AdminCoupon> = {}): AdminCoupon => ({
    id: "c1", code: "WELCOME10", name: "Welcome offer", description: null, internalNotes: null, discountType: "PERCENT", discountValue: "10.00",
    maxDiscountAmount: "150.00", headline: "10% off, up to ₹150", minOrderAmount: "300.00", maxOrderAmount: null,
    validFrom: "2026-11-19T18:30:00Z", validUntil: "2026-11-30T18:29:00Z", usageLimitTotal: 100, usageLimitPerCustomer: null,
    fulfilmentScope: "BOTH", minItemQuantity: null, excludeDiscountedItems: false, listed: true, active: true,
    includeCategoryIds: [], includeItemIds: [], excludeCategoryIds: [], excludeItemIds: [],
    status: "ACTIVE", redemptions: 12, discountGiven: "640.00", used: true, createdAt: "2026-11-19T06:00:00Z", updatedAt: "2026-11-19T06:00:00Z", ...over,
  });
  const list = (coupons: AdminCoupon[]): CouponList => ({
    summary: { total: 3, active: 1, scheduled: 0, expired: 1, disabled: 1, exhausted: 0, redemptions: 117, discountGiven: "4250.00" }, coupons,
  });
  const three = [
    coupon(),
    coupon({ id: "c2", code: "SAVE100", name: null, headline: "₹100 off", discountType: "FLAT", discountValue: "100.00", maxDiscountAmount: null, status: "DISABLED", active: false, redemptions: 5, usageLimitTotal: 50, used: false }),
    coupon({ id: "c3", code: "FESTIVE20", name: null, headline: "20% off", status: "EXPIRED", redemptions: 100, usageLimitTotal: 100 }),
  ];

  it("shows the totals and each coupon's discount, validity, usage and status", async () => {
    vi.spyOn(adminCouponApi, "list").mockResolvedValue(list(three));
    renderWithProviders(<CouponsBoard />);
    const table = await screen.findByRole("table", { name: "Coupons" }, LOADED);
    await within(table).findByText("WELCOME10", {}, LOADED);
    expect(screen.getByText("Total coupons")).toBeInTheDocument();
    expect(screen.getByText("₹4,250")).toBeInTheDocument();
    const row = within(table).getByText("WELCOME10").closest("tr")!;
    expect(within(row).getByText("10% off, up to ₹150")).toBeInTheDocument();
    expect(within(row).getByText("20 Nov – 30 Nov")).toBeInTheDocument();
    expect(within(row).getByText("12 / 100")).toBeInTheDocument();
    expect(within(row).getByText("Active")).toBeInTheDocument();
    expect(within(within(table).getByText("SAVE100").closest("tr")!).getByText("Disabled")).toBeInTheDocument();
    expect(within(within(table).getByText("FESTIVE20").closest("tr")!).getByText("Expired")).toBeInTheDocument();
  }, TEST_LIMIT);

  it("asks the server again when a status filter is chosen", async () => {
    const api = vi.spyOn(adminCouponApi, "list").mockResolvedValue(list(three));
    renderWithProviders(<CouponsBoard />);
    await screen.findByRole("table", { name: "Coupons" }, LOADED);
    await userEvent.click(screen.getByRole("button", { name: /Expired/ }));
    await waitFor(() => expect(api).toHaveBeenLastCalledWith({ q: "", status: "EXPIRED", sort: "newest" }), LOADED);
  }, TEST_LIMIT);

  it("checks a new coupon before sending it, then creates it in capitals with the typed rules", async () => {
    vi.spyOn(adminCouponApi, "list").mockResolvedValue(list([]));
    vi.spyOn(adminCouponApi, "menuOptions").mockResolvedValue({ categories: [], items: [] });
    const create = vi.spyOn(adminCouponApi, "create").mockResolvedValue(coupon());
    renderWithProviders(<CouponsBoard />);
    await userEvent.click(await screen.findByRole("button", { name: "Create coupon" }, LOADED));
    const dialog = await screen.findByRole("dialog", { name: "Create coupon" }, LOADED);

    await userEvent.click(within(dialog).getByRole("button", { name: "Create coupon" }));
    expect(within(dialog).getByText("Enter the discount")).toBeInTheDocument();
    expect(within(dialog).getByText(/Use 3 to 30 letters/)).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText(/Coupon code/), "welcome 10");
    expect(within(dialog).getByLabelText(/Coupon code/)).toHaveValue("WELCOME10");
    await userEvent.type(within(dialog).getByLabelText(/Percentage off/), "10");
    await userEvent.type(within(dialog).getByLabelText(/Maximum discount/), "150");
    await userEvent.type(within(dialog).getByLabelText(/Minimum order/), "300");
    await userEvent.type(within(dialog).getByLabelText(/Total uses/), "100");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create coupon" }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1), LOADED);
    expect(create.mock.calls[0][0]).toMatchObject({
      code: "WELCOME10", discountType: "PERCENT", discountValue: 10, maxDiscountAmount: 150, minOrderAmount: 300, usageLimitTotal: 100,
      fulfilmentScope: "BOTH", active: true, listed: false, validFrom: null, validUntil: null, includeCategoryIds: [], excludeItemIds: [],
    });
    expect(await screen.findByText("WELCOME10 created.", {}, LOADED)).toBeInTheDocument();
  }, 40_000);

  it("shows the server's refusal of a duplicate code next to the code field", async () => {
    vi.spyOn(adminCouponApi, "list").mockResolvedValue(list([]));
    vi.spyOn(adminCouponApi, "menuOptions").mockResolvedValue({ categories: [], items: [] });
    vi.spyOn(adminCouponApi, "create").mockRejectedValue(new ApiError(422, "VALIDATION_FAILED", "Please check the form.", [{ field: "code", message: "A coupon with this code already exists." }]));
    renderWithProviders(<CouponsBoard />);
    await userEvent.click(await screen.findByRole("button", { name: "Create coupon" }, LOADED));
    const dialog = await screen.findByRole("dialog", { name: "Create coupon" }, LOADED);
    await userEvent.type(within(dialog).getByLabelText(/Coupon code/), "SAVE100");
    await userEvent.type(within(dialog).getByLabelText(/Percentage off/), "10");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create coupon" }));
    expect(await within(dialog).findByText("A coupon with this code already exists.", {}, LOADED)).toBeInTheDocument();
  }, 40_000);

  it("disables a coupon from its actions and says it stops working at once", async () => {
    vi.spyOn(adminCouponApi, "list").mockResolvedValue(list(three));
    const setActive = vi.spyOn(adminCouponApi, "setActive").mockResolvedValue(coupon({ active: false, status: "DISABLED" }));
    renderWithProviders(<CouponsBoard />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Actions for WELCOME10" }, LOADED))[0]);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Disable" }, LOADED));
    await waitFor(() => expect(setActive).toHaveBeenCalledWith("c1", false), LOADED);
    expect(await screen.findByText("WELCOME10 is disabled. It stops working at once.", {}, LOADED)).toBeInTheDocument();
  }, TEST_LIMIT);

  it("asks before deleting, and passes on the server's refusal for a coupon that orders have used", async () => {
    vi.spyOn(adminCouponApi, "list").mockResolvedValue(list(three));
    const remove = vi.spyOn(adminCouponApi, "remove").mockRejectedValue(new ApiError(409, "COUPON_HAS_HISTORY", "This coupon has been used on orders, so it is kept for their records. Disable it instead; it will stop working at once."));
    renderWithProviders(<CouponsBoard />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Actions for WELCOME10" }, LOADED))[0]);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }, LOADED));
    const dialog = await screen.findByRole("dialog", { name: "Delete coupon WELCOME10?" }, LOADED);
    expect(remove).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete coupon" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("c1"), LOADED);
    expect(await screen.findByText(/kept for their records\. Disable it instead/, {}, LOADED)).toBeInTheDocument();
  }, TEST_LIMIT);
});

describe("Coupon helpers", () => {
  it("reads and writes dates as Indian time whatever the device's own time zone is", () => {
    expect(fromIstInput("2026-11-20T09:00")).toBe("2026-11-20T03:30:00.000Z");
    expect(toIstInput("2026-11-20T03:30:00.000Z")).toBe("2026-11-20T09:00");
    expect(fromIstInput("")).toBeNull();
    expect(toIstInput(null)).toBe("");
  });

  it("writes redemption history as CSV without letting a name run as a spreadsheet formula", () => {
    const csv = redemptionsCsv("WELCOME10", [{
      orderNumber: 41, customerName: "=HYPERLINK(\"x\")", customerPhone: "+919876543210", redeemedAt: "2026-11-20T03:30:00Z",
      discountAmount: "50.00", orderSubtotal: "500.00", orderTotal: "450.00", status: "APPLIED", orderStatus: "COMPLETED",
    }]);
    const [head, row] = csv.split("\r\n");
    expect(head.startsWith("Coupon,Order,Customer,Mobile")).toBe(true);
    expect(row).toContain("WELCOME10,#41,\"'=HYPERLINK(\"\"x\"\")\",'+919876543210");
    expect(row).toContain("50.00,500.00,450.00,Redeemed,COMPLETED");
  });
});
