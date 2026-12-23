import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cartStore } from "@/lib/cart";
import type { MenuCategory, MenuItemDetail, MenuItemSummary, RestaurantInfo } from "@/lib/types";
import { ItemDetail } from "./ItemDetail";
import { MenuBrowser, orderingNotice } from "./MenuBrowser";

// The published restaurant settings. null (the default) is what these tests always had: settings not loaded,
// so ordering counts as closed. The ordering tests below switch it on.
let restaurant: Pick<RestaurantInfo, "ordering"> | null = null;
vi.mock("@/hooks/useSiteData", () => ({
  useRestaurant: () => restaurant,
  useCustomerSession: () => ({ status: "signed-out", name: null }),
}));
const ordering = (o: Partial<RestaurantInfo["ordering"]> = {}): RestaurantInfo["ordering"] =>
  ({ acceptingOrders: true, selfPickup: true, driveIn: true, delivery: false, onlinePayment: false, payAtPickup: true, ...o });

beforeEach(() => {
  restaurant = null;
  cartStore.clear();
});

// Test fixtures only: they never reach the database or the real menu.
const cats: MenuCategory[] = [
  { id: "c1", name: "Starters", slug: "starters", description: null, imageUrl: null, itemCount: 2 },
  { id: "c2", name: "Mains", slug: "mains", description: null, imageUrl: null, itemCount: 1 },
];
const item = (o: Partial<MenuItemSummary>): MenuItemSummary => ({
  id: "i", slug: "i", name: "Item", description: null, imageUrl: null, dietType: "VEG", price: "100.00", currency: "INR",
  available: true, featured: false, categorySlug: "starters", categoryName: "Starters", ...o,
});
const items = [
  item({ id: "1", slug: "test-veg", name: "Test Veg Starter", price: "120.00" }),
  item({ id: "2", slug: "test-chicken", name: "Test Chicken Starter", dietType: "NON_VEG", price: "220.00", available: false }),
  item({ id: "3", slug: "test-main", name: "Test Main", price: "300.00", categorySlug: "mains", categoryName: "Mains" }),
];
// Each dish renders twice (desktop grid + mobile rows); count headings in one layout.
const names = () => [...new Set(screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent))];

describe("MenuBrowser", () => {
  it("groups all dishes by category and links each to its details page", () => {
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    expect(screen.getByRole("heading", { level: 2, name: /Starters/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Mains/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /View details/ })[0]).toHaveAttribute("href", "/menu/item/test-veg");
  });

  it("filters by diet, availability and search, and shows the no-match state", async () => {
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Veg only" }));
    expect(names()).not.toContain("Test Chicken Starter");
    await userEvent.click(screen.getByRole("button", { name: "Veg only" }));
    await userEvent.click(screen.getByRole("button", { name: "Available now" }));
    expect(names()).not.toContain("Test Chicken Starter");
    await userEvent.type(screen.getByLabelText("Search dishes"), "zzz");
    expect(screen.getByText("No dishes match your filters")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(names().length).toBeGreaterThanOrEqual(3);
  });

  it("an item sold at MRP says MRP (never ₹0), cannot be added, and comes last in both price orders", async () => {
    restaurant = { ordering: ordering() };
    const water = item({ id: "9", slug: "test-water", name: "Test Water", price: "0.00" });
    renderWithProviders(<MenuBrowser categories={cats} items={[water, ...items]} activeCategory={null} />);
    expect(screen.getAllByText("MRP").length).toBeGreaterThan(0);
    expect(screen.queryByText("₹0")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /: Test Water$/ })).not.toBeInTheDocument();
    for (const order of ["price-low", "price-high"]) {
      await userEvent.selectOptions(screen.getByLabelText("Sort dishes"), order);
      expect(names().at(-1)).toContain("Test Water");
    }
  });

  it("the Featured and New filters appear only when the menu marks such dishes", async () => {
    const { unmount } = renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    expect(screen.queryByRole("button", { name: "Featured" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New" })).not.toBeInTheDocument();
    unmount();
    renderWithProviders(<MenuBrowser categories={cats} activeCategory={null}
      items={[...items, item({ id: "7", name: "Test Star", featured: true }), item({ id: "8", name: "Test Fresh", newArrival: true })]} />);
    await userEvent.click(screen.getByRole("button", { name: "Featured" }));
    expect(names()).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Any diet" }));
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    expect(names()).toHaveLength(1);
  });

  it("shows the coming-soon state for an empty menu (no invented dishes)", () => {
    renderWithProviders(<MenuBrowser categories={[]} items={[]} activeCategory={null} />);
    expect(screen.getByText("Our menu is being prepared")).toBeInTheDocument();
  });

  it("shows an empty category state with a way back", () => {
    renderWithProviders(<MenuBrowser categories={cats} items={[]} activeCategory={cats[1]} />);
    expect(screen.getByText("No dishes in Mains yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the full menu" })).toHaveAttribute("href", "/menu");
  });
});

// Dish names as shown (the heading also carries the diet marker's screen-reader text, so read the link).
const dishes = () => [...new Set(screen.queryAllByRole("heading", { level: 3 }).map((h) => h.querySelector("a")?.textContent ?? h.textContent))];

describe("MenuBrowser: search, filters, sorting and categories", () => {
  it("search has the placeholder, a clear button only while there is text, and searches descriptions too", async () => {
    renderWithProviders(<MenuBrowser categories={cats} items={[...items, item({ id: "4", slug: "t4", name: "Test Soup", description: "With chicken stock", dietType: "NON_VEG" })]} activeCategory={null} />);
    const search = screen.getByLabelText("Search dishes");
    expect(search).toHaveAttribute("placeholder", "Search dishes...");
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
    await userEvent.type(search, "chicken");
    expect(dishes().sort()).toEqual(["Test Chicken Starter", "Test Soup"]);
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search).toHaveValue("");
    expect(search).toHaveFocus();
    expect(dishes()).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
  });

  it("combines search, diet and availability, and reports the number of results", async () => {
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    await userEvent.type(screen.getByLabelText("Search dishes"), "starter");
    expect(dishes().sort()).toEqual(["Test Chicken Starter", "Test Veg Starter"]);
    await userEvent.click(screen.getByRole("button", { name: "Non-veg" }));
    expect(dishes()).toEqual(["Test Chicken Starter"]);
    expect(screen.getByRole("button", { name: "Non-veg" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Any diet" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent("1 dish");
    await userEvent.click(screen.getByRole("button", { name: "Available now" })); // the chicken starter is unavailable
    expect(screen.getByText("No dishes match your filters")).toBeInTheDocument();
    expect(screen.getByText(/Nothing matches “starter”/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Any diet" }));
    // "Any diet" clears the diet and "Available now" (as it always has); the search still applies.
    expect(dishes().sort()).toEqual(["Test Chicken Starter", "Test Veg Starter"]);
    expect(screen.getByRole("button", { name: "Available now" })).toHaveAttribute("aria-pressed", "false");
  });

  it("sorts by price and by name without changing what is listed", async () => {
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    const sort = screen.getByLabelText("Sort dishes");
    expect(within(sort).getAllByRole("option").map((o) => o.textContent)).toEqual(["Sort: Recommended", "Price: low to high", "Price: high to low", "Name: A–Z"]);
    await userEvent.selectOptions(sort, "price-high");
    expect(dishes()).toEqual(["Test Main", "Test Chicken Starter", "Test Veg Starter"]);
    await userEvent.selectOptions(sort, "price-low");
    expect(dishes()).toEqual(["Test Veg Starter", "Test Chicken Starter", "Test Main"]);
    await userEvent.selectOptions(sort, "name");
    expect(dishes()).toEqual(["Test Chicken Starter", "Test Main", "Test Veg Starter"]);
  });

  it("'Available now' with nothing available says so and offers the full list", async () => {
    renderWithProviders(<MenuBrowser categories={cats} items={[items[1]]} activeCategory={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Available now" }));
    expect(screen.getByText("No dishes are available right now")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show all dishes" }));
    expect(dishes()).toEqual(["Test Chicken Starter"]);
  });

  it("lists exactly the configured categories and marks the current one", () => {
    renderWithProviders(<MenuBrowser categories={cats} items={[items[2]]} activeCategory={cats[1]} />);
    const nav = screen.getAllByRole("navigation", { name: "Menu categories" })[0];
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["All", "Starters", "Mains"]);
    expect(within(nav).getByRole("link", { name: "Mains" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
    expect(within(nav).getByRole("link", { name: "Starters" })).toHaveAttribute("href", "/menu/starters");
  });

  it("the pickup notice follows the published ordering settings and never offers delivery", () => {
    expect(orderingNotice(ordering())).toBe("Self Pickup & Drive-in Pickup. Delivery coming soon.");
    expect(orderingNotice(ordering({ driveIn: false }))).toBe("Self Pickup. Delivery coming soon.");
    expect(orderingNotice(ordering({ selfPickup: false }))).toBe("Drive-in Pickup. Delivery coming soon.");
    expect(orderingNotice(ordering({ acceptingOrders: false }))).toBe("Online ordering is not open right now. You can still browse the menu.");
    expect(orderingNotice(ordering({ delivery: true }))).not.toMatch(/Delivery\b(?! coming soon)/);
    expect(orderingNotice(undefined)).toBe("Pickup orders only. Delivery coming soon.");
    restaurant = { ordering: ordering({ driveIn: false }) };
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    expect(screen.getByText("Self Pickup. Delivery coming soon.")).toBeInTheDocument();
  });
});

describe("MenuBrowser: bestsellers, badges and descriptions", () => {
  const rich = [
    item({ id: "1", slug: "a", name: "Test Tikka", price: "269.00", originalPrice: "299.00", bestseller: true }),
    item({ id: "2", slug: "b", name: "Test Fries", price: "129.00", newArrival: true }),
    item({ id: "3", slug: "c", name: "Test Curry", price: "249.00", dietType: "NON_VEG", bestseller: true, categorySlug: "mains", categoryName: "Mains" }),
    item({ id: "4", slug: "d", name: "Test Dal", price: "189.00", categorySlug: "mains", categoryName: "Mains" }),
  ];
  const described: MenuCategory[] = [{ ...cats[0], description: "Made to share." }, cats[1]];

  it("the Bestsellers filter appears only when the menu marks bestsellers, and combines with the others", async () => {
    const { unmount } = renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    expect(screen.queryByRole("button", { name: "Bestsellers" })).toBeNull();
    unmount();
    renderWithProviders(<MenuBrowser categories={cats} items={rich} activeCategory={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Bestsellers" }));
    expect(dishes().sort()).toEqual(["Test Curry", "Test Tikka"]);
    await userEvent.click(screen.getByRole("button", { name: "Veg only" }));
    expect(dishes()).toEqual(["Test Tikka"]);
    await userEvent.click(screen.getByRole("button", { name: "Any diet" }));
    expect(dishes()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Bestsellers" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows Bestseller and New as text, the earlier price struck through, and the category description", () => {
    renderWithProviders(<MenuBrowser categories={described} items={rich} activeCategory={null} />);
    const tikka = screen.getAllByRole("heading", { level: 3, name: /Test Tikka/ })[0].closest("article")!;
    expect(within(tikka).getByText("Bestseller")).toBeInTheDocument();
    expect(within(tikka).getByText("₹269")).toBeInTheDocument();
    expect(within(tikka).getByText("₹299").closest("s")).toHaveTextContent("was ₹299");
    const fries = screen.getAllByRole("heading", { level: 3, name: /Test Fries/ })[0].closest("article")!;
    expect(within(fries).getByText("New")).toBeInTheDocument();
    expect(within(fries).queryByText("Bestseller")).toBeNull();
    expect(fries.querySelector("s")).toBeNull(); // no "was" price invented
    expect(screen.getByText("Made to share.")).toBeInTheDocument();
  });
});
describe("MenuBrowser: ordering from the menu", () => {
  const cartBar = () => document.querySelector<HTMLElement>("[data-sticky-actions]");
  // Each dish renders in both layouts; these use the first (desktop grid) card of a dish.
  const first = <T,>(list: T[]) => list[0];

  it("adds a dish, then shows its quantity control; the cart bar appears with the real count", async () => {
    restaurant = { ordering: ordering() };
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    expect(cartBar()).toBeNull(); // empty cart: no bar
    await userEvent.click(first(screen.getAllByRole("button", { name: "Add to Cart: Test Veg Starter" })));
    expect(cartStore.get().lines).toMatchObject([{ menuItemId: "1", quantity: 1, portionId: null, addOnIds: [], unitPrice: "120.00" }]);
    expect(screen.queryByRole("button", { name: "Add to Cart: Test Veg Starter" })).toBeNull();
    const qty = first(screen.getAllByRole("group", { name: "Quantity of Test Veg Starter" }));
    expect(within(qty).getByRole("status")).toHaveTextContent("1");
    expect(cartBar()).toHaveTextContent("1 item in your cart");
    expect(within(cartBar()!).getByRole("link", { name: /View Cart/ })).toHaveAttribute("href", "/cart");
    expect(cartBar()).toHaveClass("sticky");
    expect(cartBar()!.textContent).not.toMatch(/₹/); // totals come from the server on the cart page

    await userEvent.click(within(qty).getByRole("button", { name: /Increase/ }));
    expect(cartStore.get().lines[0].quantity).toBe(2);
    await userEvent.click(first(screen.getAllByRole("button", { name: "Add to Cart: Test Main" })));
    expect(cartBar()).toHaveTextContent("3 items in your cart");
  });

  it("minus at one removes the dish and brings the Add button back", async () => {
    restaurant = { ordering: ordering() };
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    await userEvent.click(first(screen.getAllByRole("button", { name: "Add to Cart: Test Veg Starter" })));
    await userEvent.click(within(first(screen.getAllByRole("group", { name: "Quantity of Test Veg Starter" }))).getByRole("button", { name: /Decrease/ }));
    expect(cartStore.get().lines).toHaveLength(0);
    expect(screen.getAllByRole("button", { name: "Add to Cart: Test Veg Starter" }).length).toBeGreaterThan(0);
    expect(cartBar()).toBeNull();
  });

  it("an unavailable dish cannot be added, even while ordering is open", () => {
    restaurant = { ordering: ordering() };
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    expect(screen.queryByRole("button", { name: /Test Chicken Starter/ })).toBeNull();
    expect(first(screen.getAllByRole("link", { name: "View details: Test Chicken Starter" }))).toHaveAttribute("href", "/menu/item/test-chicken");
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
  });

  it("a dish with portions or add-ons goes to its page to choose them instead of a one-tap add", () => {
    restaurant = { ordering: ordering() };
    renderWithProviders(<MenuBrowser categories={cats} items={[item({ id: "9", slug: "test-thali", name: "Test Thali", hasOptions: true })]} activeCategory={null} />);
    expect(screen.queryByRole("button", { name: /Add to Cart: Test Thali/ })).toBeNull();
    expect(first(screen.getAllByRole("link", { name: "Customize: Test Thali" }))).toHaveAttribute("href", "/menu/item/test-thali");
  });

  it("nothing can be added while online ordering is closed", () => {
    restaurant = { ordering: ordering({ acceptingOrders: false }) };
    renderWithProviders(<MenuBrowser categories={cats} items={items} activeCategory={null} />);
    expect(screen.queryByRole("button", { name: /Add to Cart/ })).toBeNull();
    expect(screen.getByText("Online ordering is not open right now. You can still browse the menu.")).toBeInTheDocument();
  });
});

const detail: MenuItemDetail = {
  item: item({ id: "d", slug: "test-biryani", name: "Test Biryani", price: "200.00" }),
  prepTimeMinutes: null,
  portions: [
    { id: "half", name: "Half", price: "200.00", isDefault: true, available: true },
    { id: "full", name: "Full", price: "350.00", isDefault: false, available: true },
  ],
  addOns: [{ id: "raita", name: "Raita", price: "30.00", isDefault: false, available: true }],
  related: [],
};

describe("ItemDetail", () => {
  it("prices portion, add-ons and quantity exactly", async () => {
    renderWithProviders(<ItemDetail detail={detail} orderingOpen />);
    expect(screen.getAllByRole("button", { name: /Add to Cart · ₹200/ }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getAllByRole("radio", { name: /Full/ })[0]);
    await userEvent.click(screen.getByRole("checkbox", { name: /Raita/ }));
    expect(screen.getByRole("button", { name: /Add to Cart · ₹380/ })).toBeEnabled();
    await userEvent.click(screen.getAllByRole("button", { name: /increase/i })[0]);
    expect(screen.getByRole("button", { name: /Add to Cart · ₹760/ })).toBeInTheDocument();
  });

  it("disables Add to Cart with an explanation while online ordering is closed", () => {
    renderWithProviders(<ItemDetail detail={detail} orderingOpen={false} />);
    const add = screen.getByRole("button", { name: /Add to Cart/ });
    expect(add).toBeDisabled();
    // Desktop: the explanation is the disabled button’s accessible description.
    expect(add).toHaveAccessibleDescription(/Online ordering is not open right now/);
    // Mobile sticky bar: the reason replaces the stepper and the button (no active controls).
    const bar = document.querySelector<HTMLElement>("[data-sticky-actions]")!;
    expect(within(bar).getByText(/Online ordering is not open right now/)).toBeInTheDocument();
    expect(within(bar).queryByRole("button")).toBeNull();
  });

  it("an MRP item explains why it cannot be ordered online", () => {
    const detail: MenuItemDetail = { item: item({ name: "Test Water", price: "0.00" }), portions: [], addOns: [], related: [], longDescription: null, dietaryInfo: null, prepTimeMinutes: null } as unknown as MenuItemDetail;
    renderWithProviders(<ItemDetail detail={detail} orderingOpen />);
    expect(screen.getByText("MRP")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not available online" })).toBeDisabled();
    expect(screen.getAllByText(/ask for it at the counter/).length).toBeGreaterThan(0);
  });

  it("says when a dish is unavailable", () => {
    renderWithProviders(<ItemDetail detail={{ ...detail, item: { ...detail.item, available: false } }} orderingOpen />);
    const add = screen.getByRole("button", { name: /Add to Cart/ });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription("This dish is currently unavailable.");
    const bar = document.querySelector<HTMLElement>("[data-sticky-actions]")!;
    expect(within(bar).getByText("This dish is currently unavailable.")).toBeInTheDocument();
    expect(within(bar).queryByRole("button")).toBeNull();
  });
});
