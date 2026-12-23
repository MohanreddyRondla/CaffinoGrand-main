import Link from "next/link";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_STAFF } from "@/app/dev/fixtures";
import AdminHomePage from "@/app/admin/page";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { ReceiptIcon } from "@/components/ui/icons";
import { adminReportApi } from "@/lib/admin-reports";
import type { StaffProfile } from "@/lib/auth";
import { staffAuth } from "@/lib/auth";

// The overview listens for order changes; tests have no server to connect to.
vi.mock("@/lib/realtime", () => ({ useOrderUpdates: () => undefined }));
import { AdminFrame } from "./AdminFrame";
import { UserMenu } from "./AdminHeader";
import { PanelEmpty, StatCard } from "./AdminParts";
import { AdminSidebar } from "./AdminSidebar";
import { StaffSessionProvider } from "./StaffSession";
import { visibleAdminNav } from "@/lib/permissions";

// Admin dashboard enhancement: KPI cards, panel empty states, sidebar indicator, count-up and entrance.

const LOADED = { timeout: 4000 };

function setReducedMotion(on: boolean) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: on && q.includes("reduce"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
  delete (globalThis as { __pathname?: string }).__pathname;
});

describe("StatCard", () => {
  it("not connected: a quiet dash for sighted users, 'Not available' for screen readers, and a neutral pill", () => {
    render(<StatCard icon={ReceiptIcon} label="Today's orders" value={null} meta="Not connected yet" />);
    expect(screen.getByText("—")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Not available")).toHaveClass("sr-only");
    expect(screen.getByText("Not connected yet")).toHaveClass("rounded-xl", "bg-cream");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("with href, the whole card is one link whose name starts with the visible label", () => {
    render(<StatCard label="Revenue today" value={null} meta="Not connected yet" href="/admin/payments" linkLabel="open payments" />);
    const link = screen.getByRole("link", { name: "Revenue today, open payments" });
    expect(link).toHaveAttribute("href", "/admin/payments");
    expect(link).toHaveClass("after:absolute", "after:inset-0");
  });

  it("only takes part in the staggered entrance when given a position, and only with motion allowed", () => {
    const { container, rerender } = render(<StatCard label="A" value={null} />);
    expect(container.firstElementChild).not.toHaveClass("motion-safe:animate-rise-in");
    rerender(<StatCard label="A" value={null} stagger={2} />);
    expect(container.firstElementChild).toHaveClass("stagger", "motion-safe:animate-rise-in");
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue("--stagger")).toBe("2");
  });
});

describe("AnimatedNumber", () => {
  it("screen readers get the final value at once; the visible digits count up to it", async () => {
    setReducedMotion(false);
    render(<p><AnimatedNumber value={42} /></p>);
    expect(screen.getByText("42", { selector: ".sr-only" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("42", { selector: "[aria-hidden=true]" })).toBeInTheDocument());
  });

  it("with reduced motion the final value shows immediately (no counting)", () => {
    setReducedMotion(true);
    render(<p><AnimatedNumber value={1250} format={(n) => `₹${Math.round(n)}`} /></p>);
    expect(screen.getByText("₹1250", { selector: "[aria-hidden=true]" })).toBeInTheDocument();
  });
});

describe("PanelEmpty", () => {
  it("uses an Inter heading (admin typography), not the display face, and one action", () => {
    render(<PanelEmpty icon={<ReceiptIcon />} title="Live orders are on the Orders board" action={<Link href="/admin/orders">Open orders</Link>} />);
    const h = screen.getByRole("heading", { level: 3, name: "Live orders are on the Orders board" });
    expect(h).not.toHaveClass("font-display");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

describe("Sidebar", () => {
  it("the active link shows the gold edge indicator; the others keep it collapsed", () => {
    (globalThis as { __pathname?: string }).__pathname = "/admin/payments";
    render(<AdminSidebar items={visibleAdminNav(PREVIEW_STAFF.owner.permissions)} />);
    const current = screen.getByRole("link", { name: "Payments" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveClass("before:scale-y-100");
    expect(screen.getByRole("link", { name: "Orders" })).toHaveClass("before:scale-y-0");
  });

  it("centres the logo and no longer repeats the ADMIN overline below it", () => {
    render(<AdminSidebar items={visibleAdminNav(PREVIEW_STAFF.owner.permissions)} />);
    expect(screen.getByRole("link", { name: "Caffino Grand admin home" })).toHaveClass("justify-center");
    expect(screen.getByRole("complementary")).not.toHaveTextContent("Admin");
  });
});

describe("admin account menu", () => {
  it("shows the name on the first line, ADMIN beneath it, and the arrow on the name's line", () => {
    render(<StaffSessionProvider staff={PREVIEW_STAFF.owner}><UserMenu /></StaffSessionProvider>);
    const name = screen.getByText("[Owner name]");
    const admin = screen.getByText("Admin");
    expect(name).toHaveClass("col-start-2", "row-start-1", "hidden", "lg:block");
    expect(admin).toHaveClass("col-start-2", "row-start-2", "justify-self-end", "text-caption", "text-muted", "uppercase");
    expect(admin).toBe(name.nextElementSibling?.nextElementSibling);
    expect(name.nextElementSibling).toHaveClass("col-start-3", "row-start-1");
  });
});

// Phase 10: the overview is connected to the dashboard API. The placeholder check ("no figures are shown")
// became: figures come only from the API, and only for sections the staff member may open.
describe("Overview", () => {
  it("KPI cards link only to sections the staff member may open; figures come from the API", async () => {
    const noPayments: StaffProfile = { ...PREVIEW_STAFF.owner, permissions: PREVIEW_STAFF.owner.permissions.filter((p) => !p.startsWith("payments.")) };
    vi.spyOn(staffAuth, "me").mockResolvedValue(noPayments);
    vi.spyOn(adminReportApi, "dashboard").mockResolvedValue({
      businessDate: "2026-11-16", timezone: "Asia/Kolkata", generatedAt: "2026-11-16T06:30:00Z", ordersToday: 0, activeOrders: 0,
      revenueToday: null, collectedToday: null, refundedToday: null, tableBookingsToday: 0, bookingsAwaitingApproval: 0, guestsToday: 0,
      openHallEnquiries: 0, liveOrders: [], todaysBookings: [], hallEnquiries: [],
    });
    render(<AdminFrame><AdminHomePage /></AdminFrame>);
    const cards = await screen.findByRole("region", { name: "Today at a glance" }, LOADED);
    expect(screen.getByRole("link", { name: "Today's orders, open the orders board" })).toHaveAttribute("href", "/admin/orders");
    expect(screen.queryByRole("link", { name: /Revenue today/ })).toBeNull(); // no permission: no card, not a zero
    await waitFor(() => expect(cards.textContent).toContain("0 in progress now"));
    expect(cards.textContent).not.toMatch(/₹/);
    // Each panel has one action (no duplicate header links).
    expect(screen.getAllByRole("link", { name: /Open orders|Open table bookings|Open party hall/ })).toHaveLength(3);
  }, 10000);
});
