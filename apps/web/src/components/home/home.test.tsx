import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerHeader } from "@/components/layout/CustomerHeader";
import { FoodImage } from "@/components/food/FoodImage";
import { publicApi } from "@/lib/public-api";
import type { MenuItemSummary, RestaurantInfo } from "@/lib/types";
import { CategorySection, GuestsAndVisit, HomeHero, PromoCards, ServiceStrip, SpecialPicks } from "./HomeSections";

vi.mock("@/lib/public-api", () => ({
  publicApi: { restaurant: vi.fn(), categories: vi.fn(), items: vi.fn(), item: vi.fn(), reviews: vi.fn() },
}));
const api = vi.mocked(publicApi);
const fail = { ok: false as const, status: 0, code: "NETWORK_ERROR" };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
});

describe("homepage static sections", () => {
  it("hero uses the approved copy and links to real routes", () => {
    renderWithProviders(<HomeHero />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    for (const href of ["/menu", "/book-a-table", "/party-hall"]) {
      expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === href)).toBe(true);
    }
  });

  it("service strip and promo cards link to pages", () => {
    renderWithProviders(<><ServiceStrip /><PromoCards /></>);
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(expect.arrayContaining(["/book-a-table", "/party-hall"]));
  });
});

describe("homepage data sections (server components)", () => {
  it("categories: shows only categories with dishes, or the coming-soon message", async () => {
    api.categories.mockResolvedValueOnce({ ok: true, data: [
      { id: "1", name: "Test Starters", slug: "test-starters", description: null, imageUrl: null, itemCount: 3 },
      { id: "2", name: "Test Empty", slug: "test-empty", description: null, imageUrl: null, itemCount: 0 },
    ] });
    const { unmount } = renderWithProviders(await CategorySection());
    expect(screen.getByRole("link", { name: /Test Starters/ })).toHaveAttribute("href", "/menu/test-starters");
    expect(screen.queryByText("Test Empty")).not.toBeInTheDocument();
    unmount();
    api.categories.mockResolvedValueOnce({ ok: true, data: [] });
    renderWithProviders(await CategorySection());
    expect(screen.getByText(/menu/i, { selector: "h3, p" })).toBeInTheDocument();
  });

  it("special picks are hidden when no dish is featured (nothing invented)", async () => {
    api.items.mockResolvedValueOnce({ ok: true, data: [] });
    const out = await SpecialPicks();
    expect(out).toBeNull();
  });

  it("special picks show featured dishes with a details link", async () => {
    const dish: MenuItemSummary = { id: "1", slug: "test-dish", name: "Test Dish", description: null, imageUrl: null, dietType: "VEG", price: "150.00", currency: "INR", available: true, featured: true, categorySlug: "s", categoryName: "S" };
    api.items.mockResolvedValueOnce({ ok: true, data: [dish] });
    renderWithProviders((await SpecialPicks())!);
    expect(screen.getByRole("heading", { name: /Test Dish/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View Full Menu/i })).toHaveAttribute("href", "/menu");
  });

  it("visit section shows only configured details; no testimonial without published reviews", async () => {
    api.reviews.mockResolvedValueOnce({ ok: true, data: [] });
    api.restaurant.mockResolvedValueOnce(fail);
    renderWithProviders(await GuestsAndVisit());
    expect(screen.queryByText("What Our Guests Say")).not.toBeInTheDocument();
    expect(screen.getByText("Karimnagar, Telangana")).toBeInTheDocument();
    expect(screen.queryByText("Opening Hours")).not.toBeInTheDocument();
    expect(screen.queryByText("Contact Us")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Get directions/ })).not.toBeInTheDocument();
  });

  it("visit section shows a published review and configured hours and phone", async () => {
    api.reviews.mockResolvedValueOnce({ ok: true, data: [{ id: "r", rating: 5, comment: "Test comment", author: "Test G.", publishedAt: "2026-10-01T00:00:00Z" }] as never });
    const info = {
      name: "Caffino Grand", address: null, phone: "+919000000002", whatsapp: null, email: null, latitude: null, longitude: null,
      openingHours: [{ dayOfWeek: 1, opensAt: "11:00", closesAt: "23:00", closesNextDay: false }],
    } as unknown as RestaurantInfo;
    api.restaurant.mockResolvedValueOnce({ ok: true, data: info });
    renderWithProviders(await GuestsAndVisit());
    expect(screen.getByText("What Our Guests Say")).toBeInTheDocument();
    expect(screen.getByLabelText("Rated 5 out of 5")).toBeInTheDocument();
    expect(screen.getByText("Mon · 11 AM – 11 PM")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /90000 00002|9000000002/ })).toHaveAttribute("href", "tel:+919000000002");
  });
});

describe("header session state", () => {
  it("guests see Login with a return path; signed-in customers see their name", () => {
    (globalThis as { __pathname?: string }).__pathname = "/menu";
    const { unmount } = renderWithProviders(<CustomerHeader account={{ signedIn: false }} />);
    expect(screen.getAllByRole("link", { name: /Login/ })[0]).toHaveAttribute("href", "/login?next=%2Fmenu");
    unmount();
    renderWithProviders(<CustomerHeader account={{ signedIn: true, name: "Test Customer" }} />);
    expect(screen.getAllByRole("link", { name: /Test Customer/ })[0]).toHaveAttribute("href", "/account");
  });
});

describe("FoodImage", () => {
  it("shows the labelled placeholder when there is no photo", () => {
    renderWithProviders(<FoodImage alt="Test dish" placeholder="Photo coming soon" />);
    expect(screen.getByRole("img", { name: "Test dish" })).toHaveTextContent("Photo coming soon");
  });

  it("falls back to the placeholder when a photo fails to load", async () => {
    renderWithProviders(<FoodImage src="https://cdn.example.test/missing.jpg" alt="Test dish" />);
    const img = screen.getByRole("img", { name: "Test dish" });
    expect(img.tagName).toBe("IMG");
    img.dispatchEvent(new Event("error"));
    await waitFor(() => expect(screen.getByText("Photo coming soon")).toBeInTheDocument());
  });
});
