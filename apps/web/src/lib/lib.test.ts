import { afterEach, describe, expect, it, vi } from "vitest";
import { fromPaise, toPaise, unitPricePaise } from "./menu";
import { directionsUrl, formatOpeningHours, whatsappUrl } from "./restaurant";
import { isPublicSite } from "./seo";
import { statusInfo } from "./status";
import type { MenuOption, RestaurantInfo } from "./types";

const opt = (id: string, price: string): MenuOption => ({ id, name: id, price, isDefault: false, available: true });

describe("menu price maths (integer paise, never floats)", () => {
  it("converts decimal strings to paise and back", () => {
    expect(toPaise("249.00")).toBe(24900);
    expect(toPaise("0.1")).toBe(10);
    expect(toPaise("19.99")).toBe(1999);
    expect(fromPaise(1999)).toBe("19.99");
    expect(fromPaise(5)).toBe("0.05");
  });

  it("portion replaces the base price; add-ons are added", () => {
    expect(unitPricePaise("199.00", undefined, [])).toBe(19900);
    expect(unitPricePaise("199.00", opt("full", "349.00"), [])).toBe(34900);
    expect(unitPricePaise("199.00", opt("half", "199.00"), [opt("cheese", "30.00"), opt("dip", "0.10")])).toBe(22910);
    // 0.1 + 0.2 style float errors cannot happen
    expect(fromPaise(unitPricePaise("0.10", undefined, [opt("a", "0.20")]))).toBe("0.30");
  });
});

describe("restaurant display helpers", () => {
  it("returns null when no hours are configured (nothing invented)", () => {
    expect(formatOpeningHours([])).toBeNull();
    expect(formatOpeningHours(undefined)).toBeNull();
  });

  it("groups identical consecutive days", () => {
    const daily = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, opensAt: "11:00", closesAt: "23:00", closesNextDay: false }));
    expect(formatOpeningHours(daily)).toEqual(["Mon–Sun · 11 AM – 11 PM"]);
    const split = [
      ...[1, 2, 3, 4, 5].map((d) => ({ dayOfWeek: d, opensAt: "12:00", closesAt: "22:30", closesNextDay: false })),
      { dayOfWeek: 6, opensAt: "11:00", closesAt: "23:00", closesNextDay: false },
    ];
    expect(formatOpeningHours(split)).toEqual(["Mon–Fri · 12 PM – 10:30 PM", "Sat · 11 AM – 11 PM"]);
  });

  it("only builds links from configured values", () => {
    expect(whatsappUrl(null)).toBeNull();
    expect(whatsappUrl("+919999999999", "Hi")).toBe("https://wa.me/919999999999?text=Hi");
    expect(directionsUrl(null)).toBeNull();
    const info = { name: "Caffino Grand", address: null, latitude: 18.4, longitude: 79.1 } as unknown as RestaurantInfo;
    expect(directionsUrl(info)).toContain("18.4,79.1");
  });
});

describe("customer status wording", () => {
  it("shows Preparing in amber for customers and blue for admin", () => {
    expect(statusInfo("order", "PREPARING", "customer").tone).toBe("warning");
    expect(statusInfo("order", "PREPARING").tone).not.toBe("warning");
  });
});

describe("SEO", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("blocks indexing until a public domain is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(isPublicSite()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    expect(isPublicSite()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.in");
    expect(isPublicSite()).toBe(true);
  });
});

describe("formatInr", () => {
  it("prints whole rupees without decimals and paise with exactly two digits", async () => {
    const { formatInr } = await import("./format");
    expect(formatInr("1250.00")).toBe("₹1,250");
    expect(formatInr("25.50")).toBe("₹25.50");
    expect(formatInr("345.5")).toBe("₹345.50");
    expect(formatInr(null)).toBeNull();
  });
});
