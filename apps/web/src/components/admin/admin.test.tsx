import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PREVIEW_STAFF } from "@/app/dev/fixtures";
import { Button } from "@/components/ui/Button";
import { activeAdminKey, adminHomeFor, visibleAdminNav } from "@/lib/permissions";
import { AdminShell } from "./AdminShell";
import { Can } from "./StaffSession";

const setPath = (p: string) => ((globalThis as { __pathname?: string }).__pathname = p);
afterEach(() => setPath("/"));

const labels = (role: keyof typeof PREVIEW_STAFF) => visibleAdminNav(PREVIEW_STAFF[role].permissions).map((i) => i.label);

describe("permission-based navigation", () => {
  it("Owner and Manager see the full sidebar in the designed order (plus Payments, added in Phase 9)", () => {
    const all = ["Overview", "Orders", "Table bookings", "Party hall", "Payments", "Menu", "Coupons & offers", "Customers", "Reports", "Settings"];
    expect(labels("owner")).toEqual(all);
    expect(labels("manager")).toEqual(all);
  });

  it("Kitchen staff only see the Orders board", () => {
    expect(labels("kitchen")).toEqual(["Orders"]);
    expect(adminHomeFor(PREVIEW_STAFF.kitchen.permissions)).toBe("/admin/orders");
    expect(adminHomeFor([])).toBe("/unauthorized");
  });

  it("highlights the right section for nested routes", () => {
    expect(activeAdminKey("/admin")).toBe("overview");
    expect(activeAdminKey("/admin/orders/123")).toBe("orders");
    expect(activeAdminKey("/admin/party-hall")).toBe("party-hall");
    expect(activeAdminKey("/admin/payments")).toBe("payments");
  });
});

describe("AdminShell", () => {
  function shell(role: keyof typeof PREVIEW_STAFF) {
    setPath("/admin/orders");
    return render(
      <AdminShell staff={PREVIEW_STAFF[role]} title="Orders" storeStatus="accepting">
        <Can permission="orders.accept"><Button>Accept</Button></Can>
        <Can permission="orders.reject"><Button>Reject</Button></Can>
        <Can permission="menu.toggle_availability"><Button>Mark unavailable</Button></Can>
        <Can permission="payments.refund"><Button>Refund</Button></Can>
      </AdminShell>,
    );
  }

  it("renders the sidebar with the active item for the Owner", () => {
    shell("owner");
    const nav = screen.getAllByRole("navigation", { name: "Admin" })[0];
    expect(within(nav).getAllByRole("link")).toHaveLength(10);
    expect(within(nav).getByRole("link", { name: "Orders" })).toHaveAttribute("aria-current", "page");
    // One h1 per breakpoint (mobile app bar / desktop top bar); CSS shows exactly one at a time.
    expect(screen.getAllByRole("heading", { level: 1, name: "Orders" })).toHaveLength(2);
    expect(screen.getByText("Accepting orders")).toBeInTheDocument();
    for (const action of ["Accept", "Reject", "Mark unavailable", "Refund"]) {
      expect(screen.getByRole("button", { name: action })).toBeInTheDocument();
    }
  });

  it("Kitchen staff do not see actions they are not allowed to perform", () => {
    shell("kitchen");
    const nav = screen.getAllByRole("navigation", { name: "Admin" })[0];
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Orders"]);
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    for (const action of ["Reject", "Mark unavailable", "Refund"]) {
      expect(screen.queryByRole("button", { name: action })).toBeNull();
    }
  });
});
