import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_INTERVAL_MS, HERO_SLIDES, HeroCarousel } from "./HeroCarousel";

let reducedMotion = false;
beforeEach(() => {
  reducedMotion = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reducedMotion && query.includes("reduce"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const current = () => screen.getAllByRole("group", { name: /of 3/, hidden: true }).filter((s) => s.getAttribute("aria-hidden") !== "true").map((s) => s.getAttribute("aria-label"));
const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

describe("HeroCarousel", () => {
  it("has three captioned slides with descriptive alt text; only the first photo is loaded eagerly", () => {
    render(<HeroCarousel />);
    expect(HERO_SLIDES).toHaveLength(3);
    const region = screen.getByRole("region", { name: "Caffino Grand highlights" });
    expect(region).toHaveAttribute("aria-roledescription", "carousel");
    for (const text of ["Our Signature Flavours", "Freshly prepared, beautifully served.", "A Place to Gather", "Good coffee, great conversations.", "Made for Every Occasion", "Discover the taste of Caffino Grand."]) {
      expect(within(region).getByText(text)).toBeInTheDocument();
    }
    const images = region.querySelectorAll("img");
    expect(images).toHaveLength(3);
    images.forEach((img) => expect(img.getAttribute("alt")!.length).toBeGreaterThan(15));
    expect([...images].map((img) => img.getAttribute("loading"))).toEqual([null, "lazy", "lazy"]);
    expect(current()).toEqual(["1 of 3"]);
  });

  it("advances by itself, waits while hovered or focused, and can be paused", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<HeroCarousel />);
    const region = screen.getByRole("region", { name: "Caffino Grand highlights" });
    await tick(50);
    await tick(HERO_INTERVAL_MS + 50);
    expect(current()).toEqual(["2 of 3"]);
    fireEvent.mouseEnter(region);
    await tick(HERO_INTERVAL_MS * 2);
    expect(current()).toEqual(["2 of 3"]); // the pointer is over it
    fireEvent.mouseLeave(region);
    await tick(HERO_INTERVAL_MS + 50);
    expect(current()).toEqual(["3 of 3"]);
    await tick(HERO_INTERVAL_MS + 50);
    expect(current()).toEqual(["1 of 3"]); // wraps round
    fireEvent.focus(screen.getByRole("button", { name: "Next slide" }));
    await tick(HERO_INTERVAL_MS * 2);
    expect(current()).toEqual(["1 of 3"]); // keyboard focus is inside it
    fireEvent.blur(screen.getByRole("button", { name: "Next slide" }), { relatedTarget: document.body });
    fireEvent.click(screen.getByRole("button", { name: "Pause slideshow" }));
    await tick(HERO_INTERVAL_MS * 2);
    expect(current()).toEqual(["1 of 3"]);
    expect(screen.getByRole("button", { name: "Play slideshow" })).toHaveAttribute("aria-pressed", "true");
  });

  it("arrows and dots change the slide; the current dot is marked", async () => {
    render(<HeroCarousel />);
    await userEvent.click(screen.getByRole("button", { name: "Next slide" }));
    expect(current()).toEqual(["2 of 3"]);
    await userEvent.click(screen.getByRole("button", { name: "Previous slide" }));
    await userEvent.click(screen.getByRole("button", { name: "Previous slide" }));
    expect(current()).toEqual(["3 of 3"]);
    await userEvent.click(screen.getByRole("button", { name: "Slide 2: A Place to Gather" }));
    expect(current()).toEqual(["2 of 3"]);
    expect(screen.getByRole("button", { name: "Slide 2: A Place to Gather" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Slide 1: Our Signature Flavours" })).not.toHaveAttribute("aria-current");
  });

  it("a sideways swipe on a touch screen changes the slide; a vertical drag or a mouse drag does not", () => {
    render(<HeroCarousel />);
    const region = screen.getByRole("region", { name: "Caffino Grand highlights" });
    fireEvent.pointerDown(region, { pointerType: "touch", clientX: 200, clientY: 100 });
    fireEvent.pointerUp(region, { pointerType: "touch", clientX: 120, clientY: 110 });
    expect(current()).toEqual(["2 of 3"]);
    fireEvent.pointerDown(region, { pointerType: "touch", clientX: 120, clientY: 100 });
    fireEvent.pointerUp(region, { pointerType: "touch", clientX: 210, clientY: 95 });
    expect(current()).toEqual(["1 of 3"]);
    fireEvent.pointerDown(region, { pointerType: "touch", clientX: 200, clientY: 100 });
    fireEvent.pointerUp(region, { pointerType: "touch", clientX: 150, clientY: 260 }); // scrolling the page
    fireEvent.pointerDown(region, { pointerType: "mouse", clientX: 200, clientY: 100 });
    fireEvent.pointerUp(region, { pointerType: "mouse", clientX: 80, clientY: 100 });
    expect(current()).toEqual(["1 of 3"]);
  });

  it("with reduced motion it never advances by itself and offers no pause button; arrows still work", async () => {
    reducedMotion = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<HeroCarousel />);
    await tick(50);
    await tick(HERO_INTERVAL_MS * 3);
    expect(current()).toEqual(["1 of 3"]);
    expect(screen.queryByRole("button", { name: /slideshow/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next slide" }));
    expect(current()).toEqual(["2 of 3"]);
  });
});
