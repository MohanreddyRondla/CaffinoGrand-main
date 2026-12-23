import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FoodCard } from "@/components/food/FoodCard";
import { CountBadge } from "./CountBadge";
import { Dropdown } from "./Dropdown";
import { Drawer, Modal } from "./Modal";
import { Pagination } from "./Pagination";
import { ToastProvider, useToast } from "./Toast";

// Phase 9.5 Step 9: motion and interaction states (presentation only).

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

describe("motion guard (globals.css)", () => {
  it("dialog and drawer motion only exists inside prefers-reduced-motion: no-preference", () => {
    const start = css.indexOf("@media (prefers-reduced-motion: no-preference) {\n  dialog[data-motion]");
    expect(start).toBeGreaterThan(-1);
    // Every data-motion rule sits after that media query opens (none outside it).
    expect(css.indexOf("dialog[data-motion]")).toBeGreaterThan(start);
  });

  it("reduced motion stops loops instead of flickering them", () => {
    const reduce = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduce).toContain("animation-iteration-count: 1 !important");
    expect(reduce).toContain("transition-duration: 0.01ms !important");
  });

  // Rule changed on 2026-11-16 at the owner's request (customer website animation brief): interaction feedback
  // keeps the original 250ms limit; the customer site's scroll reveals and hero entrance may be longer, within
  // the limits below, and only inside the reduced-motion-safe block that holds them.
  const blockStart = css.indexOf(" * Customer website motion (scroll reveals");
  const blockEnd = css.indexOf(" * Reduced motion: no transitions");
  const longest = (text: string) => Math.max(...[...text.matchAll(/(\d+)ms/g)].map((m) => Number(m[1])));

  it("interaction motion stays short: nothing outside the customer-reveal block is longer than 250ms", () => {
    expect(blockStart).toBeGreaterThan(-1);
    expect(blockEnd).toBeGreaterThan(blockStart);
    expect(longest(css.slice(0, blockStart) + css.slice(blockEnd))).toBeLessThanOrEqual(250);
  });

  it("customer reveals: at most 700ms, the hero entrance at most 1100ms, all inside the no-preference query", () => {
    const block = css.slice(blockStart, blockEnd);
    const hero = block.slice(block.indexOf("/* Hero entrance"), block.indexOf("/* Photos fade in"));
    expect(hero.length).toBeGreaterThan(0);
    expect(longest(hero)).toBeLessThanOrEqual(1100);
    expect(longest(block.replace(hero, ""))).toBeLessThanOrEqual(700);
    // Every rule that hides or moves something sits after the query opens, so reduced motion never hides content.
    const query = block.indexOf("@media (prefers-reduced-motion: no-preference) {");
    expect(query).toBeGreaterThan(-1);
    for (const rule of ['[data-reveal-state="pending"]', ".hero-in {", ".hero-image-in {", ".parallax-soft {", "[data-reveal-immediate]"]) {
      expect(block.indexOf(rule), rule).toBeGreaterThan(query);
    }
  });
});

describe("dialogs and drawers", () => {
  it("mark their motion style for the CSS (modal rises, drawers slide from their own edge)", () => {
    render(
      <>
        <Modal open title="Log out?" onClose={() => {}} />
        <Drawer open title="Order" onClose={() => {}} />
        <Drawer open side="left" title="Menu" onClose={() => {}} />
      </>,
    );
    const dialogs = screen.getAllByRole("dialog", { hidden: true });
    expect(dialogs.map((d) => d.getAttribute("data-motion"))).toEqual(["modal", "drawer-right", "drawer-left"]);
  });
});

describe("toast and dropdown", () => {
  function Trigger() {
    const toast = useToast();
    return <button onClick={() => toast.show("Saved")}>Show</button>;
  }

  it("a new toast enters with the motion-safe animation only", async () => {
    render(<ToastProvider><Trigger /></ToastProvider>);
    await userEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByRole("status")).toHaveClass("motion-safe:animate-toast-in");
  });

  it("the dropdown menu enters with the motion-safe animation only", async () => {
    render(<Dropdown label="Account" trigger="Me" items={[{ key: "a", label: "Log out", onSelect: () => {} }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByRole("menu")).toHaveClass("motion-safe:animate-menu-in");
  });
});

describe("cart count badge", () => {
  it("does not pulse when it first appears, pulses when the count goes up, not when it goes down", () => {
    const { rerender } = render(<CountBadge count={2} label="items" />);
    expect(screen.getByLabelText("2 items")).not.toHaveClass("motion-safe:animate-badge-bump");
    rerender(<CountBadge count={3} label="items" />);
    const bumped = screen.getByLabelText("3 items");
    expect(bumped).toHaveClass("motion-safe:animate-badge-bump");
    rerender(<CountBadge count={1} label="items" />);
    // Same element (no restart) after a decrease.
    expect(screen.getByLabelText("1 items")).toBe(bumped);
  });

  it("restarts the pulse on each increase", () => {
    const { rerender } = render(<CountBadge count={1} label="items" />);
    rerender(<CountBadge count={2} label="items" />);
    const first = screen.getByLabelText("2 items");
    rerender(<CountBadge count={3} label="items" />);
    expect(screen.getByLabelText("3 items")).not.toBe(first);
  });
});

describe("interaction states", () => {
  // Rule changed on 2026-11-16 at the owner's request (second UI pass, "smooth animation rebuild"): the card
  // rises 4px (was 2px) and its deep shadow fades in on ::after instead of animating box-shadow.
  it("food cards lift on hover (4px, shadow faded in on ::after; mouse only and not with reduced motion)", () => {
    render(<FoodCard item={{ id: "1", name: "Paneer Tikka", price: "249.00", dietType: "VEG", available: true }} onAddToCart={() => {}} />);
    expect(screen.getByRole("article")).toHaveClass("product-card");
    // The lift sits inside both the no-preference query and a hover + fine-pointer query.
    const noPreference = css.lastIndexOf("@media (prefers-reduced-motion: no-preference) {");
    const lift = css.indexOf(".product-card:hover { translate: 0 -4px; }");
    expect(lift).toBeGreaterThan(noPreference);
    expect(css.slice(noPreference, lift + 40)).toContain("@media (hover: hover) and (pointer: fine) {\n    .product-card:hover { translate");
    // The shadow is not transitioned on the card itself: only the pseudo-element's opacity changes.
    expect(css).toContain(".product-card::after {");
    expect(css).toMatch(/\.product-card \{\s*transition: translate 300ms var\(--ease-smooth\), border-color 300ms var\(--ease-smooth\);/);
    expect(css).not.toContain("transition: all");
  });

  it("disabled pagination buttons give no hover or pressed feedback", () => {
    render(<Pagination page={1} totalPages={3} onPageChange={() => {}} />);
    const prev = screen.getByRole("button", { name: "Previous page" });
    expect(prev).toBeDisabled();
    expect(prev).toHaveClass("enabled:hover:bg-cream", "disabled:cursor-not-allowed");
    expect(prev).not.toHaveClass("hover:bg-cream");
  });
});
