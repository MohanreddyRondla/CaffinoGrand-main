import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminMenuApi, type AdminCategory, type AdminItem, type AdminItemDetail, type ItemPage, type MenuSummary } from "@/lib/admin-menu";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { renderWithProviders } from "@/test/render";
import { MenuBoard } from "./MenuBoard";

// Phase 10 menu management screen. Every API call is mocked; the server enforces the same rules again.

const LOADED = { timeout: 10_000 };
const VIEW = ["menu.view"];
const MANAGE = ["menu.view", "menu.manage", "menu.toggle_availability"];
const staff = (permissions: string[]): StaffProfile =>
  ({ id: "u1", email: "o@caffino.test", displayName: "Owner", roles: ["OWNER"], permissions } as unknown as StaffProfile);

const category = (over: Partial<AdminCategory>): AdminCategory => ({
  id: "c1", name: "Test Starters", slug: "test-starters", description: null, imageUrl: null, sortOrder: 1, active: true,
  itemCount: 2, archivedItemCount: 0, deletable: false, updatedAt: "2026-11-16T05:00:00Z", ...over,
});
const dish = (over: Partial<AdminItem>): AdminItem => ({
  id: "i1", slug: "test-samosa", name: "Test Samosa", description: "Crisp and hot", imageUrl: null, dietType: "VEG", price: "40.00", currency: "INR",
  prepTimeMinutes: null, available: true, featured: false, sortOrder: 0, archived: false, categoryId: "c1", categoryName: "Test Starters",
  categoryActive: true, portionCount: 0, addOnCount: 0, updatedAt: "2026-11-16T05:00:00Z", ...over,
});
const CATEGORIES = [category({}), category({ id: "c2", name: "Test Drinks", slug: "test-drinks", sortOrder: 2, itemCount: 0, deletable: true })];
const ITEMS = [dish({}), dish({ id: "i2", name: "Test Chicken Tikka", slug: "test-chicken-tikka", dietType: "NON_VEG", price: "249.50", available: false, featured: true, portionCount: 2, addOnCount: 1 })];
const SUMMARY: MenuSummary = {
  categories: 2, activeCategories: 2, items: 2, availableItems: 1, unavailableItems: 1, featuredItems: 1, archivedItems: 3,
  recentlyUpdated: [{ id: "i2", name: "Test Chicken Tikka", categoryName: "Test Starters", price: "249.50", available: false, updatedAt: "2026-11-16T05:00:00Z" }],
};
const page = (items: AdminItem[]): ItemPage => ({ items, page: 0, size: 25, totalPages: 1, total: items.length });

function mockApi(over: { summary?: MenuSummary; categories?: AdminCategory[]; items?: AdminItem[] } = {}) {
  return {
    summary: vi.spyOn(adminMenuApi, "summary").mockResolvedValue(over.summary ?? SUMMARY),
    categories: vi.spyOn(adminMenuApi, "categories").mockResolvedValue(over.categories ?? CATEGORIES),
    items: vi.spyOn(adminMenuApi, "items").mockResolvedValue(page(over.items ?? ITEMS)),
  };
}

// Form-filling tests type into several fields (user-event), like the other admin board tests (20 s there too).
vi.setConfig({ testTimeout: 20_000 });

// Each dish is rendered twice (desktop table and mobile cards), so lookups are scoped to the table.
const table = () => screen.getByRole("table", { name: "Dishes" });
/** Waits until the dishes have loaded (the skeleton rows are gone). */
const ready = () => waitFor(() => expect(within(table()).getByText("Test Samosa")).toBeInTheDocument(), LOADED);
const dishSwitch = (name: string) => within(table()).getByRole("switch", { name: `${name} available` });

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("Menu board", () => {
  it("shows the figures, categories and dishes the API returns", async () => {
    mockApi();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    expect(await screen.findByText("2 items · 2 categories · 1 unavailable", {}, LOADED)).toBeInTheDocument();
    await ready();

    const glance = screen.getByRole("region", { name: "Menu at a glance" });
    expect(within(glance).getByText("3 archived")).toBeInTheDocument();
    expect(within(glance).getByText("2 shown to customers")).toBeInTheDocument();

    const categories = screen.getByRole("region", { name: "Categories" });
    expect(within(categories).getByRole("button", { name: /All items/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(categories).getByRole("button", { name: /^Test Starters/ })).toHaveTextContent("(2)");

    const rows = within(table()).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText("Test Samosa")).toBeInTheDocument();
    expect(within(rows[1]).getByText("₹40")).toBeInTheDocument();
    expect(within(rows[2]).getByText("₹249.50")).toBeInTheDocument(); // money is formatted, never recalculated
    expect(within(rows[2]).getByText("Featured")).toBeInTheDocument();
    expect(within(rows[2]).getByText("2 portions · 1 add-on")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Non-vegetarian")).toHaveClass("sr-only"); // the marker is named for screen readers
    expect(dishSwitch("Test Samosa")).toHaveAttribute("aria-checked", "true");
    expect(dishSwitch("Test Chicken Tikka")).toHaveAttribute("aria-checked", "false");
  });

  it("a failed request shows an error and a retry, never a zero or an empty menu", async () => {
    vi.spyOn(adminMenuApi, "summary").mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again."));
    vi.spyOn(adminMenuApi, "categories").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    const items = vi.spyOn(adminMenuApi, "items").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);

    expect(await screen.findByRole("heading", { name: "Dishes could not be loaded" }, LOADED)).toBeInTheDocument();
    expect(screen.getByText("The menu figures could not be loaded.")).toBeInTheDocument();
    const glance = screen.getByRole("region", { name: "Menu at a glance" });
    expect(within(glance).getAllByText("Not available")).toHaveLength(5);
    expect(within(glance).getAllByText("Could not load")).toHaveLength(5);
    expect(within(glance).queryByText("0")).toBeNull();
    expect(screen.queryByText("No dishes yet")).toBeNull();

    items.mockResolvedValue(page(ITEMS));
    await userEvent.setup().click(within(screen.getByRole("region", { name: /All items/ })).getByRole("button", { name: "Try again" }));
    await ready();
  });

  it("the Available switch calls the API, confirms in a toast and reloads", async () => {
    const api = mockApi();
    const set = vi.spyOn(adminMenuApi, "setAvailability").mockResolvedValue(dish({ available: false }));
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    await user.click(dishSwitch("Test Samosa"));
    expect(set).toHaveBeenCalledWith("i1", false);
    expect(await screen.findByText("Test Samosa marked unavailable. Customers cannot order it.")).toBeInTheDocument();
    await waitFor(() => expect(api.items).toHaveBeenCalledTimes(2));
  });

  it("a failed availability change is reported and nothing is assumed", async () => {
    mockApi();
    vi.spyOn(adminMenuApi, "setAvailability").mockRejectedValue(new ApiError(409, "ITEM_ARCHIVED", "This dish is archived. Restore it first."));
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    await user.click(dishSwitch("Test Samosa"));
    expect(await screen.findByRole("alert")).toHaveTextContent("This dish is archived. Restore it first.");
    expect(dishSwitch("Test Samosa")).toHaveAttribute("aria-checked", "true");
  });

  it("search, filters, sorting and category choice are sent to the server", async () => {
    const api = mockApi();
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();

    await user.type(screen.getByRole("searchbox", { name: "Search dishes" }), "tikka");
    await waitFor(() => expect(api.items).toHaveBeenLastCalledWith(expect.objectContaining({ q: "tikka", page: 0 })));

    await user.click(screen.getByRole("button", { name: "Unavailable" }));
    await waitFor(() => expect(api.items).toHaveBeenLastCalledWith(expect.objectContaining({ availability: "UNAVAILABLE", archived: false })));

    await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "PRICE_HIGH");
    await waitFor(() => expect(api.items).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "PRICE_HIGH" })));

    await user.click(screen.getByRole("button", { name: /^Test Drinks/ }));
    await waitFor(() => expect(api.items).toHaveBeenLastCalledWith(expect.objectContaining({ category: "c2" })));
    expect(screen.getByRole("heading", { level: 2, name: "Test Drinks" })).toBeInTheDocument();
  });

  it("dishes move up and down inside a chosen category, sending the whole order", async () => {
    mockApi();
    const reorder = vi.spyOn(adminMenuApi, "reorderItems").mockResolvedValue(undefined);
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    expect(within(table()).queryByRole("button", { name: "Move Test Samosa down" })).not.toBeInTheDocument(); // all categories mixed
    await userEvent.click(screen.getByRole("button", { name: /^Test Starters/ }));
    const down = await within(table()).findByRole("button", { name: "Move Test Samosa down" });
    expect(within(table()).getByRole("button", { name: "Move Test Samosa up" })).toBeDisabled();
    await userEvent.click(down);
    await waitFor(() => expect(reorder).toHaveBeenCalledWith("c1", ["i2", "i1"]));
  });

  it("archived dishes can be restored, not edited", async () => {
    const api = mockApi();
    const restore = vi.spyOn(adminMenuApi, "restore").mockResolvedValue(dish({ available: false }));
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    api.items.mockResolvedValue(page([dish({ archived: true })]));
    await user.click(screen.getByRole("button", { name: /Archived/ }));
    await waitFor(() => expect(api.items).toHaveBeenLastCalledWith(expect.objectContaining({ archived: true })));
    await waitFor(() => expect(within(table()).getByRole("button", { name: "Restore" })).toBeInTheDocument(), LOADED);
    const row = within(table()).getAllByRole("row")[1];
    expect(within(row).queryByRole("button", { name: "Edit" })).toBeNull();
    expect(within(row).queryByRole("switch")).toBeNull();
    await user.click(within(row).getByRole("button", { name: "Restore" }));
    expect(restore).toHaveBeenCalledWith("i1");
  });

  it("removing a dish asks first and explains that past orders are kept", async () => {
    mockApi();
    const archive = vi.spyOn(adminMenuApi, "archive").mockResolvedValue(dish({ archived: true }));
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    const row = within(table()).getAllByRole("row")[1];
    await user.click(within(row).getByRole("button", { name: "Remove" }));
    const dialog = screen.getByRole("dialog", { name: "Remove Test Samosa from the menu?" });
    expect(dialog).toHaveTextContent("Past orders are not changed");
    expect(archive).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Remove from menu" }));
    expect(archive).toHaveBeenCalledWith("i1");
  });

  it("view-only staff see the menu without any way to change it", async () => {
    mockApi();
    renderWithProviders(<MenuBoard staff={staff(VIEW)} />);
    await ready();
    expect(screen.queryByRole("button", { name: "Add item" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: /Actions for/ })).toBeNull();
    const rows = within(table()).getAllByRole("row");
    expect(within(rows[1]).getByText("Available")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Unavailable")).toBeInTheDocument();
  });

  it("an empty menu says so and asks for a category first", async () => {
    mockApi({ summary: { ...SUMMARY, categories: 0, activeCategories: 0, items: 0, availableItems: 0, unavailableItems: 0, featuredItems: 0, archivedItems: 0, recentlyUpdated: [] }, categories: [], items: [] });
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    expect(await screen.findByRole("heading", { name: "No dishes yet" }, LOADED)).toBeInTheDocument();
    expect(screen.getByText("Add a category first, then add dishes to it.")).toBeInTheDocument();
    expect(screen.getByText(/No categories yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add item" })).toBeDisabled();
    expect(screen.getByText("Dishes you add or change will be listed here.")).toBeInTheDocument();
  });
});

describe("Categories", () => {
  it("adds a category and reports a duplicate name on the field", async () => {
    mockApi();
    const create = vi.spyOn(adminMenuApi, "createCategory")
      .mockRejectedValueOnce(new ApiError(409, "CATEGORY_NAME_TAKEN", "A category with this name already exists."))
      .mockResolvedValue(category({ id: "c3", name: "Test Desserts" }));
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    await user.click(screen.getByRole("button", { name: "Add" }));
    const dialog = screen.getByRole("dialog", { name: "Add category" });

    await user.click(within(dialog).getByRole("button", { name: "Save category" }));
    expect(within(dialog).getByText("Enter a category name")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/^Category name/), "Test Desserts");
    await user.click(within(dialog).getByRole("button", { name: "Save category" }));
    expect(await within(dialog).findByText("A category with this name already exists.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save category" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenLastCalledWith({ name: "Test Desserts", description: null, active: true });
    expect(await screen.findByText("Category Test Desserts added.")).toBeInTheDocument();
  });

  it("reorders with the full list of ids and offers Delete only for a category that never held a dish", async () => {
    mockApi();
    const reorder = vi.spyOn(adminMenuApi, "reorderCategories").mockResolvedValue(CATEGORIES);
    const remove = vi.spyOn(adminMenuApi, "deleteCategory").mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();

    await user.click(screen.getByRole("button", { name: "Actions for Test Starters" }));
    let menu = screen.getByRole("menu", { name: "Actions for Test Starters" });
    expect(within(menu).queryByRole("menuitem", { name: "Delete" })).toBeNull(); // has dishes
    expect(within(menu).getByRole("menuitem", { name: "Move up" })).toBeDisabled();
    await user.click(within(menu).getByRole("menuitem", { name: "Move down" }));
    expect(reorder).toHaveBeenCalledWith(["c2", "c1"]);

    await waitFor(() => expect(screen.getByRole("button", { name: "Actions for Test Drinks" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Actions for Test Drinks" }));
    menu = screen.getByRole("menu", { name: "Actions for Test Drinks" });
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete the category Test Drinks?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete category" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("c2"));
  });
});

describe("Add / edit item drawer", () => {
  const detail: AdminItemDetail = {
    item: dish({ id: "i2", name: "Test Chicken Tikka", dietType: "NON_VEG", price: "249.50", prepTimeMinutes: 20 }),
    options: [
      { id: "o1", kind: "PORTION", name: "Half", price: "249.50", isDefault: true, available: true, sortOrder: 1 },
      { id: "o2", kind: "PORTION", name: "Full", price: "449.00", isDefault: false, available: true, sortOrder: 2 },
    ],
    timesOrdered: 4,
  };

  it("validates before calling the API and sends money as text", async () => {
    mockApi();
    const create = vi.spyOn(adminMenuApi, "createItem").mockResolvedValue({ item: dish({ id: "i9", name: "Test Lassi" }), options: [], timesOrdered: 0 });
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    await user.click(screen.getByRole("button", { name: "Add item" }));
    const drawer = screen.getByRole("dialog", { name: "Add menu item" });

    await user.click(within(drawer).getByRole("button", { name: "Save item" }));
    expect(within(drawer).getByText("Enter the dish name")).toBeInTheDocument();
    expect(within(drawer).getByText("Choose a category")).toBeInTheDocument();
    expect(within(drawer).getByText("Enter a price like 249 or 249.50")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.type(within(drawer).getByLabelText(/^Item name/), "  Test Lassi ");
    await user.selectOptions(within(drawer).getByLabelText(/^Category/), "c2");
    const price = within(drawer).getByLabelText(/^Price/);
    await user.type(price, "80.555");
    await user.click(within(drawer).getByRole("button", { name: "Save item" }));
    expect(within(drawer).getByText("Enter a price like 249 or 249.50")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.clear(price);
    await user.type(price, "80.5");
    await user.click(within(drawer).getByRole("radio", { name: "Contains egg" }));
    await user.click(within(drawer).getByRole("button", { name: "Add add-on" }));
    await user.type(within(drawer).getByLabelText(/^Name/), "Extra Sugar");
    await user.type(within(drawer).getAllByLabelText(/^Price/)[1], "10");
    await user.click(within(drawer).getByRole("button", { name: "Save item" }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenCalledWith({
      name: "Test Lassi", categoryId: "c2", price: "80.5", description: null, dietType: "EGG", prepTimeMinutes: null, available: true, featured: false,
      options: [{ id: undefined, kind: "ADD_ON", name: "Extra Sugar", price: "10", isDefault: false, available: true }],
    });
    expect(await screen.findByText("Test Lassi saved. It now appears on the menu.")).toBeInTheDocument();
  });

  it("loads a dish for editing, keeps one default portion and shows server field errors", async () => {
    mockApi();
    vi.spyOn(adminMenuApi, "item").mockResolvedValue(detail);
    const update = vi.spyOn(adminMenuApi, "updateItem").mockRejectedValue(
      new ApiError(400, "VALIDATION_FAILED", "Please check the highlighted fields.", [{ field: "price", message: "Enter a price like 249 or 249.50" }]));
    const user = userEvent.setup();
    renderWithProviders(<MenuBoard staff={staff(MANAGE)} />);
    await ready();
    const row = within(table()).getAllByRole("row")[2];
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    const drawer = screen.getByRole("dialog", { name: "Edit menu item" });
    expect(await within(drawer).findByDisplayValue("Test Chicken Tikka")).toBeInTheDocument();
    expect(within(drawer).getByText(/On 4 past orders/)).toBeInTheDocument();
    expect(within(drawer).getByLabelText(/^Preparation time/)).toHaveValue("20");

    const defaults = within(drawer).getAllByRole("checkbox", { name: "Selected by default" });
    expect(defaults[0]).toBeChecked();
    await user.click(defaults[1]);
    expect(defaults[0]).not.toBeChecked();
    expect(defaults[1]).toBeChecked();

    await user.click(within(drawer).getByRole("button", { name: "Save item" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][0]).toBe("i2");
    expect(update.mock.calls[0][1].options).toEqual([
      { id: "o1", kind: "PORTION", name: "Half", price: "249.50", isDefault: false, available: true },
      { id: "o2", kind: "PORTION", name: "Full", price: "449.00", isDefault: true, available: true },
    ]);
    expect(await within(drawer).findByText("Enter a price like 249 or 249.50")).toBeInTheDocument();
    expect(drawer).toHaveAttribute("open"); // stays open so nothing typed is lost
  });
});
