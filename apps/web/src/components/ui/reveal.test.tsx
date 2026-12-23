import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Carousel } from "./Carousel";
import { Reveal, RevealText } from "./Reveal";

// Customer website motion primitives. jsdom has no IntersectionObserver, so one is provided here.
type IO = { cb: IntersectionObserverCallback; observed: Set<Element> };
let observers: IO[] = [];
let reduced = false;

beforeEach(() => {
  observers = [];
  reduced = false;
  vi.stubGlobal("IntersectionObserver", class {
    private io: IO;
    constructor(cb: IntersectionObserverCallback) { this.io = { cb, observed: new Set() }; observers.push(this.io); }
    observe(el: Element) { this.io.observed.add(el); }
    unobserve(el: Element) { this.io.observed.delete(el); }
    disconnect() { this.io.observed.clear(); }
  });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce") ? reduced : false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
});
afterEach(() => vi.unstubAllGlobals());

/** Places the element at a vertical position, as the layout would. */
const at = (top: number) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: top, toJSON() {} });
const enter = (el: Element) => act(() => { for (const io of observers) if (io.observed.has(el)) io.cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], {} as IntersectionObserver); });

describe("Reveal", () => {
  it("waits below the fold, appears once when scrolled to, and stops watching (no replay)", () => {
    at(2000);
    render(<Reveal>Section</Reveal>);
    const el = screen.getByText("Section");
    expect(el).toHaveAttribute("data-reveal", "up");
    expect(el).toHaveAttribute("data-reveal-state", "pending");
    enter(el);
    expect(el).toHaveAttribute("data-reveal-state", "shown");
    expect(observers.every((io) => !io.observed.has(el))).toBe(true);
  });

  it("content already on screen at load is never hidden", () => {
    at(300);
    render(<Reveal>Top section</Reveal>);
    expect(screen.getByText("Top section")).not.toHaveAttribute("data-reveal-state");
    expect(observers.every((io) => io.observed.size === 0)).toBe(true);
  });

  it("with reduced motion nothing is hidden or watched", () => {
    reduced = true;
    at(2000);
    render(<Reveal>Calm section</Reveal>);
    expect(screen.getByText("Calm section")).not.toHaveAttribute("data-reveal-state");
    expect(observers).toHaveLength(0);
  });

  it("without IntersectionObserver the content is simply shown", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    Reflect.deleteProperty(window, "IntersectionObserver");
    at(2000);
    render(<Reveal>Old browser</Reveal>);
    expect(screen.getByText("Old browser")).not.toHaveAttribute("data-reveal-state");
  });

  it("stops watching when it is removed, and passes variant, delay, element and attributes through", () => {
    at(2000);
    const { unmount } = render(<ul><Reveal as="li" variant="scale" delay={180} className="card" aria-label="Offer">Item</Reveal></ul>);
    const el = screen.getByRole("listitem", { name: "Offer" });
    expect(el).toHaveAttribute("data-reveal", "scale");
    expect(el).toHaveClass("card");
    expect(el.style.getPropertyValue("--reveal-delay")).toBe("180ms");
    expect(observers.some((io) => io.observed.has(el))).toBe(true);
    unmount();
    expect(observers.every((io) => io.observed.size === 0)).toBe(true);
  });
});

describe("RevealText", () => {
  it("keeps the heading's text and accessible name while splitting it into words", () => {
    at(2000);
    render(<h2><RevealText text="Explore Our Menu" /></h2>);
    const h = screen.getByRole("heading", { name: "Explore Our Menu" });
    expect(h.textContent).toBe("Explore Our Menu");
    const words = [...h.querySelectorAll<HTMLElement>(".reveal-word")];
    expect(words.map((w) => w.textContent)).toEqual(["Explore", "Our", "Menu"]);
    expect(words.map((w) => w.style.getPropertyValue("--i"))).toEqual(["0", "1", "2"]);
    const wrap = h.querySelector("[data-reveal='words']")!;
    expect(wrap).toHaveAttribute("data-reveal-state", "pending");
    enter(wrap);
    expect(wrap).toHaveAttribute("data-reveal-state", "shown");
  });

  it("immediate (page titles) plays on load and is never left waiting for a scroll", () => {
    at(2000);
    render(<h1><RevealText immediate text="Book a Table" /></h1>);
    const wrap = screen.getByRole("heading", { name: "Book a Table" }).querySelector("[data-reveal='words']")!;
    expect(wrap).toHaveAttribute("data-reveal-immediate");
    expect(wrap).not.toHaveAttribute("data-reveal-state");
  });
});

describe("Carousel", () => {
  const size = (el: HTMLElement, scrollWidth: number, clientWidth: number, scrollLeft = 0) => {
    Object.defineProperty(el, "scrollWidth", { value: scrollWidth, configurable: true });
    Object.defineProperty(el, "clientWidth", { value: clientWidth, configurable: true });
    Object.defineProperty(el, "scrollLeft", { value: scrollLeft, configurable: true, writable: true });
  };
  const items = <><li>One</li><li>Two</li><li>Three</li></>;

  it("is a plain labelled list with no arrows when everything fits", () => {
    render(<Carousel label="Menu categories">{items}</Carousel>);
    expect(screen.getByRole("list", { name: "Menu categories" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows arrows when the row overflows, disables them at the ends and scrolls by most of a screen", () => {
    render(<Carousel label="Menu categories">{items}</Carousel>);
    const track = screen.getByRole("list", { name: "Menu categories" });
    const scrollBy = vi.fn();
    track.scrollBy = scrollBy;
    size(track, 900, 300);
    fireEvent.scroll(track);
    const prev = screen.getByRole("button", { name: "Previous: Menu categories" });
    const next = screen.getByRole("button", { name: "Next: Menu categories" });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 240, behavior: "smooth" });
    size(track, 900, 300, 600); // scrolled to the end
    fireEvent.scroll(track);
    expect(next).toBeDisabled();
    expect(prev).toBeEnabled();
    fireEvent.click(prev);
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -240, behavior: "smooth" });
  });

  it("arrows move by whole cards: (card width + gap) × the number that fit", () => {
    render(<Carousel label="Bestsellers">{items}</Carousel>);
    const track = screen.getByRole("list", { name: "Bestsellers" });
    const scrollBy = vi.fn();
    track.scrollBy = scrollBy;
    track.style.columnGap = "20px";
    (track.firstElementChild as HTMLElement).getBoundingClientRect = () => ({ width: 260 } as DOMRect);
    size(track, 2000, 900); // 900px shows three 260px cards (3 × 280 = 840)
    fireEvent.scroll(track);
    fireEvent.click(screen.getByRole("button", { name: "Next: Bestsellers" }));
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 840, behavior: "smooth" });
  });

  it("scrolls without smooth animation when the visitor prefers reduced motion", () => {
    reduced = true;
    render(<Carousel label="Picks">{items}</Carousel>);
    const track = screen.getByRole("list", { name: "Picks" });
    const scrollBy = vi.fn();
    track.scrollBy = scrollBy;
    size(track, 900, 300);
    fireEvent.scroll(track);
    fireEvent.click(screen.getByRole("button", { name: "Next: Picks" }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 240, behavior: "auto" });
  });
});
