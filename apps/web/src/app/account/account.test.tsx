import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountProvider } from "@/components/account/AccountContext";
import { ToastProvider } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import type { CustomerProfile } from "@/lib/auth";
import { customerApi } from "@/lib/customer-api";
import AddressesPage from "./addresses/AddressesView";
import BookingsPage from "./bookings/BookingsView";
import { AccountFrame as AccountLayout } from "@/components/account/AccountFrame";
import OrdersPage from "./orders/OrdersView";
import AccountOverviewPage from "./AccountOverview";
import ProfilePage from "./profile/ProfileView";
import SettingsPage from "./settings/SettingsView";

vi.mock("@/lib/customer-api", () => ({
  customerApi: {
    profile: vi.fn(), updateProfile: vi.fn(), addresses: vi.fn(), addAddress: vi.fn(), deleteAddress: vi.fn(),
    makeDefaultAddress: vi.fn(), orders: vi.fn(), bookings: vi.fn(), preferences: vi.fn(), updatePreferences: vi.fn(),
  },
}));
const mocked = vi.mocked(customerApi);

const me: CustomerProfile = {
  id: "p1", phone: "+919000000001", fullName: "Test Customer", email: null, vehicleNumber: null, vehicleDescription: null,
  memberSince: "2026-01-15T10:00:00Z",
};

function withAccount(ui: ReactNode, profile = me) {
  return render(<ToastProvider><AccountProvider initial={profile}>{ui}</AccountProvider></ToastProvider>);
}

beforeEach(() => {
  (globalThis as { __pathname?: string }).__pathname = "/account/orders";
  // Header/announcement probes (restaurant info, session) – the API is "down" for them in tests.
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
});

describe("protected account routes", () => {
  it("redirects a guest to login and remembers where they were going", async () => {
    mocked.profile.mockRejectedValue(new ApiError(401, "UNAUTHENTICATED", "Log in"));
    render(<ToastProvider><AccountLayout><p>secret</p></AccountLayout></ToastProvider>);
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalledWith("/login?next=%2Faccount%2Forders"));
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
  });

  it("marks an expired session so the login page can explain it", async () => {
    mocked.profile.mockRejectedValue(new ApiError(401, "SESSION_EXPIRED", "Expired"));
    render(<ToastProvider><AccountLayout><p>secret</p></AccountLayout></ToastProvider>);
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalledWith("/login?expired=1&next=%2Faccount%2Forders"));
  });

  it("does not log the customer out on a network failure; offers a retry", async () => {
    mocked.profile.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand.")).mockResolvedValue(me);
    render(<ToastProvider><AccountLayout><p>account content</p></AccountLayout></ToastProvider>);
    expect(await screen.findByText("We could not load your account")).toBeInTheDocument();
    expect(useRouter().replace).not.toHaveBeenCalledWith(expect.stringContaining("/login"));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("account content")).toBeInTheDocument();
    // One vertical side navigation (large screens); the horizontal tab bar is gone.
    expect(screen.getAllByRole("navigation", { name: "Account" }).length).toBe(1);
  });

  it("has no website footer, and a section page goes back to the account home", async () => {
    mocked.profile.mockResolvedValue(me);
    render(<ToastProvider><AccountLayout><p>account content</p></AccountLayout></ToastProvider>);
    expect(await screen.findByText("account content")).toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Orders" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/account");
  });

  it("the account home has no tab or side navigation and goes back to the website", async () => {
    (globalThis as { __pathname?: string }).__pathname = "/account";
    mocked.profile.mockResolvedValue(me);
    render(<ToastProvider><AccountLayout><p>account content</p></AccountLayout></ToastProvider>);
    expect(await screen.findByText("account content")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Account" })).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
  });
});

describe("account pages", () => {
  it("overview shows the customer's own details", () => {
    withAccount(<AccountOverviewPage />);
    const profile = screen.getByRole("region", { name: "My Profile" });
    expect(within(profile).getByText("Test Customer")).toBeInTheDocument();
    expect(within(profile).getByText("+91 90000 00001")).toBeInTheDocument();
    expect(within(profile).getByText("Member since")).toBeInTheDocument();
    expect(within(profile).queryByText("Email")).not.toBeInTheDocument(); // none on file, so none shown
    expect(within(profile).getByRole("link", { name: "Edit Profile" })).toHaveAttribute("href", "/account/profile");
    expect(screen.getByRole("button", { name: /Log out/ })).toBeInTheDocument();
  });

  it("overview links to every account section and shows the email when there is one", () => {
    withAccount(<AccountOverviewPage />, { ...me, email: "test@example.com" });
    const sections = screen.getByRole("navigation", { name: "Account sections" });
    for (const [name, href] of [["My Addresses", "/account/addresses"], ["My Orders", "/account/orders"], ["My Bookings", "/account/bookings"], ["Notifications", "/account/notifications"], ["Settings", "/account/settings"]]) {
      expect(within(sections).getByRole("link", { name: new RegExp("^" + name) })).toHaveAttribute("href", href);
    }
    expect(within(sections).getAllByRole("link")).toHaveLength(5); // Notifications was added with the customer notification centre
    expect(screen.getByText("test@example.com")).toBeInTheDocument();
  });

  it("profile validates, saves and keeps the phone read-only", async () => {
    mocked.updateProfile.mockResolvedValue({ ...me, fullName: "New Name", email: "new@example.com" });
    withAccount(<ProfilePage />);
    expect(screen.getByLabelText(/Mobile number/)).toBeDisabled();
    const email = screen.getByLabelText(/Email/);
    await userEvent.type(email, "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
    await userEvent.clear(email);
    await userEvent.type(email, "new@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ email: "new@example.com" })));
    expect(await screen.findByText("Profile saved.")).toBeInTheDocument();
  });

  it("profile shows server field errors", async () => {
    mocked.updateProfile.mockRejectedValue(new ApiError(400, "VALIDATION_FAILED", "Invalid", [{ field: "email", message: "Email already in use" }]));
    withAccount(<ProfilePage />);
    await userEvent.type(screen.getByLabelText(/Email/), "a@b.co");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Email already in use")).toBeInTheDocument();
  });

  it("addresses: empty state, add with validation, default and delete with confirmation", async () => {
    const saved = { id: "a1", label: "Home", line1: "1-2-3 Test Street", line2: null, landmark: null, city: "Karimnagar", state: "Telangana", postalCode: "505001", isDefault: false };
    mocked.addresses.mockResolvedValueOnce([]).mockResolvedValue([saved]);
    mocked.addAddress.mockResolvedValue(saved);
    mocked.makeDefaultAddress.mockResolvedValue({ ...saved, isDefault: true });
    mocked.deleteAddress.mockResolvedValue(undefined);
    withAccount(<AddressesPage />);
    expect(await screen.findByText("No saved addresses")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Add address" }));
    await userEvent.click(screen.getByRole("button", { name: "Save address" }));
    expect(screen.getByText("Enter a 6-digit PIN code.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/House \/ flat and street/), "1-2-3 Test Street");
    await userEvent.type(screen.getByLabelText(/PIN code/), "505001");
    await userEvent.click(screen.getByRole("button", { name: "Save address" }));
    await waitFor(() => expect(mocked.addAddress).toHaveBeenCalledWith(expect.objectContaining({ line1: "1-2-3 Test Street", postalCode: "505001" })));
    expect(await screen.findByText("Home")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Make default" }));
    await waitFor(() => expect(mocked.makeDefaultAddress).toHaveBeenCalledWith("a1"));

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this address?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete address" }));
    await waitFor(() => expect(mocked.deleteAddress).toHaveBeenCalledWith("a1"));
  });

  it("orders: history with customer status wording, and the empty state", async () => {
    mocked.orders.mockResolvedValueOnce([
      { orderNumber: 1001, status: "PREPARING", paymentStatus: "PAID", paymentMethod: "ONLINE", fulfilmentType: "DRIVE_IN", totalAmount: "450.00", currency: "INR", itemCount: 3, itemsPreview: ["Test A", "Test B"], placedAt: "2026-11-01T13:00:00Z", scheduledFor: null },
    ]);
    const { unmount } = withAccount(<OrdersPage />);
    expect(await screen.findByText("Order #1001")).toBeInTheDocument();
    expect(screen.getByText("Preparing")).toBeInTheDocument();
    expect(screen.getByText(/Drive-in pickup/)).toBeInTheDocument();
    expect(screen.getByText(/and more \(3 items\)/)).toBeInTheDocument();
    unmount();
    mocked.orders.mockResolvedValueOnce([]);
    withAccount(<OrdersPage />);
    expect(await screen.findByText("No orders yet")).toBeInTheDocument();
  });

  it("orders: API error offers a retry", async () => {
    mocked.orders.mockRejectedValueOnce(new ApiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.")).mockResolvedValue([]);
    withAccount(<OrdersPage />);
    expect(await screen.findByText("Orders could not be loaded")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No orders yet")).toBeInTheDocument();
  });

  it("bookings: table bookings and party hall enquiries, with empty states", async () => {
    mocked.bookings.mockResolvedValue({
      tableBookings: [{ bookingNumber: 77, status: "CONFIRMED", startsAt: "2026-11-20T14:30:00Z", partySize: 4, seatingPreference: null, occasion: null }],
      partyHallEnquiries: [],
    });
    withAccount(<BookingsPage />);
    expect(await screen.findByText("Booking #77")).toBeInTheDocument();
    expect(screen.getByText(/4 guests/)).toBeInTheDocument();
    expect(screen.getByText("No party hall enquiries yet")).toBeInTheDocument();
  });

  it("settings: toggles preferences and saves only the changes", async () => {
    mocked.preferences.mockResolvedValue([
      { channel: "WHATSAPP", category: "ORDER_UPDATES", enabled: true },
      { channel: "SMS", category: "MARKETING", enabled: false },
    ]);
    mocked.updatePreferences.mockResolvedValue([]);
    withAccount(<SettingsPage />);
    const offers = await screen.findByRole("checkbox", { name: "Offers by SMS" });
    expect(offers).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Order updates by WhatsApp" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Save preferences" })).toBeDisabled();
    await userEvent.click(offers);
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalledWith([{ channel: "SMS", category: "MARKETING", enabled: true }]));
    expect(screen.getByRole("button", { name: /Log out/ })).toBeInTheDocument();
  });
});
