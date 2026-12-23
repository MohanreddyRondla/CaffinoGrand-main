import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_STAFF } from "@/app/dev/fixtures";
import AdminMenuPage from "@/app/admin/menu/page";
import AdminCustomersPage from "@/app/admin/customers/page";
import AdminReportsPage from "@/app/admin/reports/page";
import AdminSettingsPage from "@/app/admin/settings/page";
import AdminNotFound from "@/app/admin/not-found";
import { ApiError } from "@/lib/api";
import { staffAuth } from "@/lib/auth";
import { AdminFrame } from "./AdminFrame";
import { AdminPage } from "./AdminGate";
import { AdminShell } from "./AdminShell";

// Phase 9.5 Step 2: persistent admin frame, mobile drawer, placeholders. The API is mocked; the
// real server keeps checking every request.

const setPath = (p: string) => ((globalThis as { __pathname?: string }).__pathname = p);
// The mocked router (src/test/setup.ts) is one shared object, so it can be read outside components.
const mockedRouter = useRouter;
const router = () => mockedRouter() as unknown as { replace: ReturnType<typeof vi.fn> };

beforeEach(() => {
  setPath("/admin/orders");
  router().replace.mockClear();
});
afterEach(() => setPath("/"));

/** The drawer element, open or closed (a closed dialog has no computed accessible name). */
const menuDialog = () => screen.getByText("Admin menu", { selector: "h2" }).closest("dialog")!;

function mockMe(role: keyof typeof PREVIEW_STAFF) {
  return vi.spyOn(staffAuth, "me").mockResolvedValue(PREVIEW_STAFF[role]);
}

describe("mobile admin drawer", () => {
  it("lists every section the Owner may open, including Party hall and Payments", async () => {
    const user = userEvent.setup();
    render(<AdminShell staff={PREVIEW_STAFF.owner} title="Orders">content</AdminShell>);
    const open = screen.getByRole("button", { name: "Open admin menu" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    await user.click(open);
    expect(open).toHaveAttribute("aria-expanded", "true");
    const drawer = screen.getByRole("dialog", { name: "Admin menu" });
    const links = within(drawer).getAllByRole("link").map((l) => l.textContent);
    expect(links).toEqual(["Overview", "Orders", "Table bookings", "Party hall", "Payments", "Menu", "Coupons & offers", "Customers", "Reports", "Settings"]);
    expect(within(drawer).getByRole("link", { name: "Orders" })).toHaveAttribute("aria-current", "page");
    expect(within(drawer).getByText("[Owner name]")).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "Log out" })).toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe("hidden"); // background does not scroll
  });

  it("Kitchen staff only get Orders in the drawer", async () => {
    const user = userEvent.setup();
    render(<AdminShell staff={PREVIEW_STAFF.kitchen} title="Orders">content</AdminShell>);
    await user.click(screen.getByRole("button", { name: "Open admin menu" }));
    const drawer = screen.getByRole("dialog", { name: "Admin menu" });
    expect(within(drawer).getAllByRole("link").map((l) => l.textContent)).toEqual(["Orders"]);
  });

  it("closes after navigating (route change) and with the close button", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AdminShell staff={PREVIEW_STAFF.owner} title="Orders">content</AdminShell>);
    await user.click(screen.getByRole("button", { name: "Open admin menu" }));
    expect(screen.getByRole("dialog", { name: "Admin menu" })).toHaveAttribute("open");
    setPath("/admin/payments");
    rerender(<AdminShell staff={PREVIEW_STAFF.owner} title="Payments">content</AdminShell>);
    expect(menuDialog()).not.toHaveAttribute("open");
    expect(document.documentElement.style.overflow).toBe("");

    await user.click(screen.getByRole("button", { name: "Open admin menu" }));
    await user.click(within(screen.getByRole("dialog", { name: "Admin menu" })).getByRole("button", { name: "Close" }));
    expect(menuDialog()).not.toHaveAttribute("open");
  });

  // Phase 10: the bell exists now because it works (see notifications.test.tsx). Before, it was left out
  // because a control that does nothing is worse than none; what must still hold is "no dead button".
  it("has a skip link to the main content and a working notification bell on the app bar and the header", async () => {
    const user = userEvent.setup();
    render(<AdminShell staff={PREVIEW_STAFF.owner} title="Orders">content</AdminShell>);
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
    const bells = screen.getAllByRole("button", { name: "Notifications" });
    expect(bells).toHaveLength(2); // mobile app bar and desktop header; one is shown at a time
    await user.click(bells[0]);
    expect(bells[0]).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    expect(await within(panel).findByText("No notifications yet")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "View all notifications" })).toHaveAttribute("href", "/admin/notifications");
  });
});

describe("persistent admin frame", () => {
  it("shows a shell-shaped placeholder (not a bare 'Loading…') until the session loads, then the page", async () => {
    mockMe("manager");
    render(
      <AdminFrame>
        <AdminPage title="Orders" meta="Pickup only" storeStatus="accepting" requires="orders.view">
          {(staff) => <p>Board for {staff.displayName}</p>}
        </AdminPage>
      </AdminFrame>,
    );
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading the admin dashboard");
    expect(await screen.findByText("Board for [Manager name]")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 1, name: "Orders" })).toHaveLength(2));
    expect(screen.getByText("Pickup only")).toBeInTheDocument();
    expect(screen.getByText("Accepting orders")).toBeInTheDocument();
  });

  it("keeps the shell mounted across navigation and re-checks the session each time", async () => {
    const me = mockMe("owner");
    const { rerender } = render(
      <AdminFrame>
        <AdminPage title="Orders">{() => <p>Orders page</p>}</AdminPage>
      </AdminFrame>,
    );
    const sidebar = await screen.findByRole("complementary");
    setPath("/admin/payments");
    rerender(
      <AdminFrame>
        <AdminPage title="Payments" requires="payments.view">{() => <p>Payments page</p>}</AdminPage>
      </AdminFrame>,
    );
    expect(await screen.findByText("Payments page")).toBeInTheDocument();
    expect(screen.getByRole("complementary")).toBe(sidebar); // same element: not remounted
    await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
  });

  it("sends a signed-out visitor to the staff login with next=", async () => {
    vi.spyOn(staffAuth, "me").mockRejectedValue(new ApiError(401, "UNAUTHENTICATED", "Sign in"));
    render(<AdminFrame><AdminPage title="Orders">{() => <p>x</p>}</AdminPage></AdminFrame>);
    await waitFor(() => expect(router().replace).toHaveBeenCalledWith("/admin/login?next=%2Fadmin%2Forders"));
  });

  it("shows a retry (not a logout) when the server cannot be reached", async () => {
    vi.spyOn(staffAuth, "me").mockRejectedValue(new ApiError(0, "NETWORK", "Could not reach the server."));
    render(<AdminFrame><AdminPage title="Orders">{() => <p>x</p>}</AdminPage></AdminFrame>);
    expect(await screen.findByRole("heading", { name: "We could not load your account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(router().replace).not.toHaveBeenCalled();
  });

  it("renders the staff login page without the frame or a session check", () => {
    const me = mockMe("owner");
    setPath("/admin/login");
    render(<AdminFrame><p>Login form</p></AdminFrame>);
    expect(screen.getByText("Login form")).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(me).not.toHaveBeenCalled();
  });
});

// Phase 10 replaced the "coming soon" placeholders with the real modules as each was built. Sections that
// are still placeholders keep the placeholder check; every section keeps the permission check.
describe("Menu, Customers, Reports and Settings sections", () => {
  const pages = [
    ["Menu", AdminMenuPage, "/admin/menu"],
    ["Customers", AdminCustomersPage, "/admin/customers"],
    ["Reports", AdminReportsPage, "/admin/reports"],
    ["Settings", AdminSettingsPage, "/admin/settings"],
  ] as const;
  const placeholders: readonly string[] = [];

  for (const [name, Page, path] of pages) {
    if (placeholders.includes(name)) it(`${name}: admin-styled coming soon for the Owner, no invented content`, async () => {
      mockMe("owner");
      setPath(path);
      render(<AdminFrame><Page /></AdminFrame>);
      expect(await screen.findByRole("heading", { level: 2, name: `${name} is not available yet` })).toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 1, name })).toHaveLength(2);
      expect(screen.getByRole("link", { name: "Back to overview" })).toHaveAttribute("href", "/admin");
      expect(screen.getAllByRole("navigation", { name: "Admin" })[0]).toBeInTheDocument(); // inside the admin shell
      expect(screen.queryByRole("table")).toBeNull();
    });

    it(`${name}: Kitchen staff are sent to /unauthorized`, async () => {
      mockMe("kitchen");
      setPath(path);
      render(<AdminFrame><Page /></AdminFrame>);
      await waitFor(() => expect(router().replace).toHaveBeenCalledWith("/unauthorized"));
      expect(screen.queryByText(`${name} is not available yet`)).toBeNull();
    });
  }

  it("unknown admin addresses show the admin not-found inside the shell", async () => {
    mockMe("manager");
    setPath("/admin/nope");
    render(<AdminFrame><AdminNotFound /></AdminFrame>);
    expect(await screen.findByRole("heading", { level: 2, name: "This admin page does not exist" })).toBeInTheDocument();
    expect(screen.getAllByRole("navigation", { name: "Admin" })[0]).toBeInTheDocument();
    await act(async () => {});
  });
});
