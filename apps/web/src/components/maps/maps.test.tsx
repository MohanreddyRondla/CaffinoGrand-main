import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { googleDirectionsUrl, googleMapsUrl, MAP_TILES, openStreetMapUrl, restaurantCoordinates } from "@/lib/maps";
import type { RestaurantInfo } from "@/lib/types";
import { LocationLinks, RestaurantLocationMap } from "./RestaurantLocationMap";

// Test coordinates only (a public landmark); they are not the restaurant's and never reach the application data.
const TEST = { latitude: 17.3616, longitude: 78.4747 };

let restaurant: Partial<RestaurantInfo> | null = null;
vi.mock("@/hooks/useSiteData", () => ({ useRestaurant: () => restaurant }));

// The real Leaflet map needs a browser layout engine; here it is replaced by a stand-in that reports what it was given.
type MapProps = { position: { latitude: number; longitude: number }; pin?: boolean; zoom?: number; name: string; address: string | null; onReady: () => void; onFail: () => void };
let lastMap: MapProps | null = null;
let mounts = 0;
vi.mock("./LeafletMap", () => ({
  default: (props: MapProps) => { lastMap = props; mounts += 1; return <div data-testid="leaflet">{props.name}</div>; },
}));

let observers: Array<{ cb: IntersectionObserverCallback; options?: IntersectionObserverInit; observed: Set<Element> }> = [];
beforeEach(() => {
  restaurant = null; lastMap = null; mounts = 0; observers = [];
  vi.stubGlobal("IntersectionObserver", class {
    private io;
    constructor(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) { this.io = { cb, options, observed: new Set<Element>() }; observers.push(this.io); }
    observe(el: Element) { this.io.observed.add(el); }
    unobserve(el: Element) { this.io.observed.delete(el); }
    disconnect() { this.io.observed.clear(); }
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const scrollNear = () => act(async () => {
  for (const io of observers) for (const el of [...io.observed]) io.cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], {} as IntersectionObserver);
  await Promise.resolve();
});
const box = () => document.querySelector<HTMLElement>("[data-map-state]")!;

describe("map links and configuration", () => {
  it("uses only published, valid coordinates and never guesses", () => {
    expect(restaurantCoordinates(null)).toBeNull();
    expect(restaurantCoordinates({ latitude: null, longitude: null })).toBeNull();
    expect(restaurantCoordinates({ latitude: 17.36, longitude: null })).toBeNull();
    expect(restaurantCoordinates({ latitude: 91, longitude: 78 })).toBeNull();
    expect(restaurantCoordinates({ latitude: 17, longitude: 181 })).toBeNull();
    expect(restaurantCoordinates({ latitude: Number.NaN, longitude: 78 })).toBeNull();
    expect(restaurantCoordinates(TEST)).toEqual(TEST);
  });

  it("builds the directions, Google Maps and OpenStreetMap links from the coordinates", () => {
    expect(googleDirectionsUrl(TEST)).toBe("https://www.google.com/maps/dir/?api=1&destination=17.3616,78.4747");
    expect(googleMapsUrl(TEST)).toBe("https://www.google.com/maps/search/?api=1&query=17.3616,78.4747");
    expect(openStreetMapUrl(TEST)).toBe("https://www.openstreetmap.org/?mlat=17.3616&mlon=78.4747#map=17/17.3616/78.4747");
  });

  it("defaults to OpenStreetMap tiles with the required, linked attribution", () => {
    expect(MAP_TILES.url).toBe("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
    expect(MAP_TILES.attribution).toContain("OpenStreetMap contributors");
    expect(MAP_TILES.attribution).toContain('href="https://www.openstreetmap.org/copyright"');
  });
});

describe("RestaurantLocationMap", () => {
  // Changed on 2026-11-17 at the owner's request ("map should be visible"): without published coordinates the
  // map now shows the town instead of a placeholder. It must still never place a pin or guess the position.
  it("until coordinates are published: a map of the town, with no pin, labelled as not the exact location", async () => {
    restaurant = { name: "Caffino Grand", latitude: null, longitude: null };
    render(<RestaurantLocationMap />);
    expect(box()).toHaveAttribute("data-map-pin", "false");
    expect(screen.getByRole("region", { name: /Map of Karimnagar, Telangana\. The exact location of Caffino Grand has not been published yet/ })).toBeInTheDocument();
    await scrollNear();
    expect(await screen.findByTestId("leaflet")).toBeInTheDocument();
    expect(mounts).toBe(1);
    expect(lastMap).toMatchObject({ pin: false, zoom: 13, position: { latitude: 18.4386, longitude: 79.1288 } });
    act(() => lastMap!.onReady());
    expect(screen.getByText(/exact location coming soon/)).toBeInTheDocument();
    // No directions or coordinate links are offered for a position that is not the restaurant's.
    const { container } = render(<LocationLinks all />);
    expect(container).toBeEmptyDOMElement();
  });

  it("loads the map only when its box comes near the screen, once, with the published position, name and address", async () => {
    restaurant = { name: "Caffino Grand", ...TEST, address: { line1: "1 Test Road", line2: null, city: "Karimnagar", state: "Telangana", postalCode: "505001", country: "IN" } };
    const { rerender } = render(<RestaurantLocationMap className="h-[300px]" />);
    expect(box()).toHaveAttribute("data-map-state", "loading");
    expect(screen.queryByTestId("leaflet")).toBeNull(); // not loaded while far from the screen
    expect(observers[0].options?.rootMargin).toBe("300px");
    await scrollNear();
    expect(await screen.findByTestId("leaflet")).toBeInTheDocument();
    expect(lastMap).toMatchObject({ position: TEST, name: "Caffino Grand", address: "1 Test Road, Karimnagar, Telangana, 505001" });
    expect(observers.every((io) => io.observed.size === 0)).toBe(true); // stopped watching
    act(() => lastMap!.onReady());
    expect(box()).toHaveAttribute("data-map-state", "ready");
    expect(screen.getByRole("region", { name: "Map showing Caffino Grand" })).toBeInTheDocument();
    rerender(<RestaurantLocationMap className="h-[300px]" />);
    expect(document.querySelectorAll("[data-testid=leaflet]")).toHaveLength(1); // one map, not a second one
  });

  it("falls back to the address and a link when the tiles cannot be loaded", async () => {
    restaurant = { name: "Caffino Grand", ...TEST, address: { line1: "1 Test Road", line2: null, city: "Karimnagar", state: "Telangana", postalCode: null, country: "IN" } };
    render(<RestaurantLocationMap />);
    await scrollNear();
    await screen.findByTestId("leaflet");
    act(() => lastMap!.onFail());
    expect(box()).toHaveAttribute("data-map-state", "failed");
    expect(screen.getByText("The map could not be loaded")).toBeInTheDocument();
    expect(screen.getByText("1 Test Road, Karimnagar, Telangana")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Open in Google Maps/ });
    expect(link).toHaveAttribute("href", googleMapsUrl(TEST));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByTestId("leaflet")).toBeNull();
  });

  it("gives up after 12 seconds if tiles neither load nor fail", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    restaurant = { name: "Caffino Grand", ...TEST };
    render(<RestaurantLocationMap />);
    await scrollNear();
    await act(async () => { await vi.advanceTimersByTimeAsync(11_000); });
    expect(box()).toHaveAttribute("data-map-state", "loading");
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    expect(box()).toHaveAttribute("data-map-state", "failed");
  });

  it("a position passed in directly is used instead of the published one", async () => {
    restaurant = { name: "Caffino Grand", latitude: null, longitude: null };
    render(<RestaurantLocationMap latitude={TEST.latitude} longitude={TEST.longitude} name="Test place" address={null} />);
    await scrollNear();
    await screen.findByTestId("leaflet");
    expect(lastMap).toMatchObject({ position: TEST, name: "Test place", address: null });
  });
});

describe("LocationLinks", () => {
  it("shows nothing without published coordinates", () => {
    restaurant = { name: "Caffino Grand", latitude: null, longitude: null };
    const { container } = render(<LocationLinks all />);
    expect(container).toBeEmptyDOMElement();
  });

  it("Get Directions alone, or all three links, each opening safely in a new tab", () => {
    restaurant = { name: "Caffino Grand", ...TEST };
    const { unmount } = render(<LocationLinks />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Get Directions/ })).toHaveAttribute("href", googleDirectionsUrl(TEST));
    unmount();
    render(<LocationLinks all />);
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([googleDirectionsUrl(TEST), googleMapsUrl(TEST), openStreetMapUrl(TEST)]);
    expect(links.map((a) => a.textContent)).toEqual(["Get Directions (opens in a new tab)", "Open in Google Maps (opens in a new tab)", "Open in OpenStreetMap (opens in a new tab)"]);
    for (const a of links) { expect(a).toHaveAttribute("target", "_blank"); expect(a).toHaveAttribute("rel", "noopener noreferrer"); }
  });
});
