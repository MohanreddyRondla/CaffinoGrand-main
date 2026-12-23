import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminNotificationApi } from "@/lib/admin-notifications";
import { adminSettingsApi, type SettingsView } from "@/lib/admin-settings";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { renderWithProviders } from "@/test/render";
import { SettingsBoard } from "./SettingsBoard";

// Phase 10 settings screen. Every API call is mocked; the server validates and authorises every save again.

vi.setConfig({ testTimeout: 20_000 });

const LOADED = { timeout: 10_000 };
const staff: StaffProfile = { id: "u1", email: "o@caffino.test", displayName: "Test Owner", roles: ["OWNER"], permissions: ["settings.view", "settings.manage"] };

/** The seeded state: almost everything unset, every customer-facing service closed. */
const view = (over: Partial<SettingsView> = {}): SettingsView => ({
  version: 7,
  canEdit: true,
  profile: {
    name: "Caffino Grand", legalName: null, gstin: null, addressLine1: null, addressLine2: null, city: "Karimnagar", state: "Telangana",
    postalCode: null, phone: null, whatsapp: null, email: null, latitude: null, longitude: null, timezone: "Asia/Kolkata", currency: "INR",
  },
  restaurantHours: [{ dayOfWeek: 5, opensAt: "11:00:00", closesAt: "23:00:00", closesNextDay: false }],
  orderingHours: [],
  ordering: { acceptingOrders: false, selfPickupEnabled: true, driveInEnabled: true, deliveryEnabled: false, defaultPrepTimeMinutes: null, pickupSlotIntervalMinutes: null, maxScheduleDaysAhead: null, minOrderAmount: null },
  charges: { taxRatePercent: null, pricesIncludeTax: null, packagingChargeType: null, packagingChargeValue: null },
  payments: { onlinePaymentEnabled: true, payAtPickupEnabled: true, codEnabled: false, provider: "RAZORPAY", mode: "TEST", providerConfigured: true, onlinePaymentLive: true, livePaymentsApproved: false },
  tableBooking: { enabled: true, openToCustomers: false, missing: ["Set how long a table is booked for."], durationMinutes: null, maxGuests: null, approvalAboveGuests: null, advanceDays: null, tables: 2, hoursWindows: 2 },
  partyHall: { openToCustomers: false, missing: ["Add at least one time slot."], hallName: "Party Hall", minGuests: null, maxGuests: null, packages: 0, slots: 0, advanceType: null, advanceValue: null, holdHours: null },
  channels: { inApp: true, sms: false, smsProvider: "DISABLED", email: false, whatsapp: false },
  policies: { refundPolicy: null, termsText: null, privacyPolicy: null },
  ...over,
});

function mockGet(v: SettingsView = view()) {
  vi.spyOn(adminNotificationApi, "preferences").mockResolvedValue([
    { topic: "ORDERS", enabled: true, available: true },
    { topic: "PAYMENTS", enabled: false, available: true },
    { topic: "SYSTEM", enabled: true, available: false },
  ]);
  return vi.spyOn(adminSettingsApi, "get").mockResolvedValue(v);
}

const tab = (name: string) => within(screen.getByRole("group", { name: "Settings sections" })).getByRole("button", { name });

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("Settings: business profile", () => {
  it("shows what is stored, with unset fields empty (nothing invented)", async () => {
    mockGet();
    renderWithProviders(<SettingsBoard staff={staff} />);
    expect(await screen.findByLabelText(/^Restaurant name/, {}, LOADED)).toHaveValue("Caffino Grand");
    for (const label of [/^GSTIN/, /^Phone/, /^WhatsApp/, /^Email/, /^Address line 1/, /^PIN code/]) {
      expect(screen.getByLabelText(label)).toHaveValue("");
    }
    expect(screen.getByLabelText(/^City/)).toHaveValue("Karimnagar");
    expect(screen.getByText("Asia/Kolkata")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled(); // nothing to save yet
    expect(screen.getByText("No unsaved changes.")).toBeInTheDocument();
  });

  it("validates before saving, then sends the loaded version and reports success", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "saveProfile").mockResolvedValue(view({ version: 8, profile: { ...view().profile, phone: "+919876543210", gstin: "36ABCDE1234F1Z5" } }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    const phone = await screen.findByLabelText(/^Phone/, {}, LOADED);

    await user.type(phone, "9876543210");
    await user.type(screen.getByLabelText(/^GSTIN/), "bad");
    await user.type(screen.getByLabelText(/^PIN code/), "5050");
    await user.type(screen.getByLabelText(/^Latitude/), "18.4386");
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Enter the number with the country code, e.g. +919876543210")).toBeInTheDocument();
    expect(screen.getByText("A GSTIN has 15 characters: 2 digits, then 13 letters or digits")).toBeInTheDocument();
    expect(screen.getByText("Enter a 6-digit PIN code")).toBeInTheDocument();
    expect(screen.getByText("Enter both latitude and longitude, or neither")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();

    await user.clear(phone);
    await user.type(phone, "+919876543210");
    await user.clear(screen.getByLabelText(/^GSTIN/));
    await user.type(screen.getByLabelText(/^GSTIN/), "36abcde1234f1z5");
    await user.clear(screen.getByLabelText(/^PIN code/));
    await user.clear(screen.getByLabelText(/^Latitude/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(7, expect.objectContaining({ name: "Caffino Grand", phone: "+919876543210", gstin: "36ABCDE1234F1Z5", postalCode: "", latitude: null, longitude: null }));
    expect(await screen.findByText("Business profile saved.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Phone/)).toHaveValue("+919876543210"));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("a save refused by the server keeps what was typed and explains why", async () => {
    mockGet();
    vi.spyOn(adminSettingsApi, "saveProfile").mockRejectedValue(
      new ApiError(409, "CONCURRENT_UPDATE", "These settings were changed by someone else. Reload the page and try again."));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await user.type(await screen.findByLabelText(/^Legal name/, {}, LOADED), "Test Foods");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("These settings were changed by someone else. Reload the page and try again.");
    expect(screen.getByLabelText(/^Legal name/)).toHaveValue("Test Foods");
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();
  });
});

describe("Settings: leaving unsaved changes", () => {
  it("asks before switching section and keeps the edit when the user stays", async () => {
    mockGet();
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await user.type(await screen.findByLabelText(/^Legal name/, {}, LOADED), "Test Foods");
    await user.click(tab("Ordering"));
    const dialog = screen.getByRole("dialog", { name: "Discard unsaved changes?" });
    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText(/^Legal name/)).toHaveValue("Test Foods");
    expect(tab("Business profile")).toHaveAttribute("aria-pressed", "true");

    await user.click(tab("Ordering"));
    await user.click(within(screen.getByRole("dialog", { name: "Discard unsaved changes?" })).getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("switch", { name: "Accept online orders" })).toBeInTheDocument();
    // No prompt when nothing was changed.
    await user.click(tab("Policies"));
    expect(screen.queryByRole("dialog", { name: "Discard unsaved changes?" })).toBeNull();
    expect(screen.getByLabelText(/^Refund policy/)).toBeInTheDocument();
  });
});

describe("Settings: hours", () => {
  it("edits windows, supports closing after midnight and rejects an impossible range", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "saveHours").mockResolvedValue(view({ version: 8 }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Hours"));
    const restaurant = screen.getByRole("region", { name: "Restaurant opening hours" });
    expect(within(restaurant).getByLabelText(/^Opens/)).toHaveValue("11:00");
    expect(within(restaurant).getByText(/Closed on:/)).toHaveTextContent("Monday, Tuesday, Wednesday, Thursday, Saturday, Sunday");
    expect(screen.getByText(/2 table booking windows and 0 party hall slots are set/)).toBeInTheDocument();

    const closes = within(restaurant).getByLabelText(/^Closes$/);
    await user.clear(closes);
    await user.type(closes, "01:00");
    await user.click(within(restaurant).getByRole("button", { name: "Save hours" }));
    expect(await within(restaurant).findByRole("alert")).toHaveTextContent("Friday: closing time must be after opening time");
    expect(save).not.toHaveBeenCalled();

    await user.click(within(restaurant).getByRole("checkbox", { name: "Closes after midnight" }));
    await user.click(within(restaurant).getByRole("button", { name: "Save hours" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(7, "restaurant", [{ dayOfWeek: 5, opensAt: "11:00", closesAt: "01:00", closesNextDay: true }]));
    expect(await screen.findByText("Restaurant opening hours saved.")).toBeInTheDocument();
  });

  it("ordering hours are a separate save and can be added from nothing", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "saveHours").mockResolvedValue(view({ version: 8 }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Hours"));
    const ordering = screen.getByRole("region", { name: "Online ordering hours" });
    expect(within(ordering).getByText("No hours set yet.")).toBeInTheDocument();
    await user.click(within(ordering).getByRole("button", { name: "Add opening window" }));
    await user.type(within(ordering).getByLabelText(/^Opens/), "10:00");
    await user.type(within(ordering).getByLabelText(/^Closes$/), "22:00");
    await user.click(within(ordering).getByRole("button", { name: "Save hours" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(7, "ordering", [{ dayOfWeek: 1, opensAt: "10:00", closesAt: "22:00", closesNextDay: false }]));
  });
});

describe("Settings: ordering, payments and GST", () => {
  it("online ordering is off as loaded, warns before switching it on, and delivery cannot be enabled", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "saveOrdering").mockResolvedValue(view({ version: 8 }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Ordering"));
    const accept = screen.getByRole("switch", { name: "Accept online orders" });
    expect(accept).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Home delivery is not available")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /delivery/i })).toBeNull();

    // Saving other fields never switches ordering on.
    await user.type(screen.getByLabelText(/^Default preparation time/), "20");
    await user.type(screen.getByLabelText(/^Minimum order/), "12.345");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Enter an amount like 150 or 150.50")).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/^Minimum order/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(7, { acceptingOrders: false, selfPickupEnabled: true, driveInEnabled: true, defaultPrepTimeMinutes: 20, pickupSlotIntervalMinutes: null, maxScheduleDaysAhead: null, minOrderAmount: "" });
  });

  it("switching ordering on shows a warning and needs a pickup method", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "saveOrdering").mockResolvedValue(view({ version: 8 }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Ordering"));
    await user.click(screen.getByRole("switch", { name: "Accept online orders" }));
    expect(screen.getByText(/Saving this opens online ordering to customers/)).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Self pickup" }));
    await user.click(screen.getByRole("switch", { name: "Drive-in pickup" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Keep at least one pickup method on while online ordering is on")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("payments show the provider's health without any credential, and only two switches can change", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "savePayments").mockResolvedValue(view({ version: 8 }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Payments and GST"));
    const payments = screen.getByRole("region", { name: "Payments" });
    expect(within(payments).getByText("Razorpay · Test mode")).toBeInTheDocument();
    expect(within(payments).getByText("Available to customers")).toBeInTheDocument();
    expect(within(payments).getByText("Not approved")).toBeInTheDocument();
    expect(within(payments).getByText(/Test mode: no real money moves/)).toBeInTheDocument();
    expect(within(payments).getAllByRole("switch").map((s) => s.getAttribute("aria-labelledby") && s.closest("div")?.textContent)).toHaveLength(2);
    expect(within(payments).queryByRole("textbox")).toBeNull(); // no key or secret field exists
    expect(payments.textContent).not.toMatch(/rzp_|secret key|key id/i);

    await user.click(within(payments).getByRole("switch", { name: "Pay online" }));
    await user.click(within(payments).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(7, { onlinePaymentEnabled: false, payAtPickupEnabled: true }));
  });

  it("GST needs to know whether prices include it; a packaging charge needs an amount", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "saveCharges").mockResolvedValue(view({ version: 8 }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Payments and GST"));
    const charges = screen.getByRole("region", { name: "GST and charges" });
    expect(within(charges).getByLabelText(/^GST rate/)).toHaveValue(""); // not set, not defaulted

    await user.type(within(charges).getByLabelText(/^GST rate/), "5");
    await user.selectOptions(within(charges).getByLabelText(/^Packaging charge/), "PER_ITEM");
    await user.click(within(charges).getByRole("button", { name: "Save changes" }));
    expect(within(charges).getByText("Say whether menu prices already include GST")).toBeInTheDocument();
    expect(within(charges).getByText("Enter the packaging charge, like 10 or 10.50")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();

    await user.click(within(charges).getByRole("radio", { name: /GST is added on top/ }));
    await user.type(within(charges).getByLabelText(/^Charge per item/), "5.5");
    await user.click(within(charges).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(7, { taxRatePercent: "5", pricesIncludeTax: false, packagingChargeType: "PER_ITEM", packagingChargeValue: "5.5" }));
  });
});

describe("Settings: booking, hall, notifications and policies", () => {
  it("table booking and party hall show what is missing and open their existing setup", async () => {
    mockGet();
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Table booking"));
    expect(screen.getByText("Online booking is not open to customers")).toBeInTheDocument();
    expect(screen.getByText("Set how long a table is booked for.")).toBeInTheDocument();
    expect(screen.getAllByText("Not set").length).toBeGreaterThanOrEqual(4);
    expect(screen.getByRole("button", { name: "Open booking setup" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to table bookings" })).toHaveAttribute("href", "/admin/bookings");

    await user.click(tab("Party hall"));
    expect(screen.getByText("Enquiries are not open to customers")).toBeInTheDocument();
    expect(screen.getByText("Add at least one time slot.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open hall setup" })).toBeInTheDocument();
  });

  it("notification preferences offer only the topics the role receives, and channels without a provider say so", async () => {
    mockGet();
    const save = vi.spyOn(adminNotificationApi, "savePreferences").mockResolvedValue([
      { topic: "ORDERS", enabled: true, available: true }, { topic: "PAYMENTS", enabled: true, available: true }, { topic: "SYSTEM", enabled: true, available: false },
    ]);
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Notifications"));
    const prefs = screen.getByRole("region", { name: "Your notifications" });
    expect(await within(prefs).findByRole("switch", { name: "Orders" })).toHaveAttribute("aria-checked", "true");
    expect(within(prefs).getByRole("switch", { name: "Payments" })).toHaveAttribute("aria-checked", "false");
    expect(within(prefs).queryByRole("switch", { name: "System" })).toBeNull();
    await user.click(within(prefs).getByRole("switch", { name: "Payments" }));
    await user.click(within(prefs).getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith([{ topic: "ORDERS", enabled: true }, { topic: "PAYMENTS", enabled: true }]));
    expect(await screen.findByText("Notification preferences saved.")).toBeInTheDocument();

    const channels = screen.getByRole("region", { name: "Delivery channels" });
    expect(within(channels).getByText("On")).toBeInTheDocument();
    expect(within(channels).getAllByText("Not configured")).toHaveLength(3);
    expect(within(channels).getByText("No SMS provider has been chosen")).toBeInTheDocument();
  });

  it("policies are saved as typed", async () => {
    mockGet();
    const save = vi.spyOn(adminSettingsApi, "savePolicies").mockResolvedValue(view({ version: 8, policies: { refundPolicy: "Refunds in 5 days.", termsText: null, privacyPolicy: null } }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={staff} />);
    await screen.findByLabelText(/^Restaurant name/, {}, LOADED);
    await user.click(tab("Policies"));
    await user.type(screen.getByLabelText(/^Refund policy/), "Refunds in 5 days.");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(7, { refundPolicy: "Refunds in 5 days.", termsText: "", privacyPolicy: "" }));
  });
});

describe("Settings: access and failures", () => {
  it("a Manager sees everything read-only, with no way to save", async () => {
    mockGet(view({ canEdit: false }));
    const user = userEvent.setup();
    renderWithProviders(<SettingsBoard staff={{ ...staff, roles: ["MANAGER"], permissions: ["settings.view"] }} />);
    expect(await screen.findByText("View only", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Restaurant name/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    await user.click(tab("Ordering"));
    expect(screen.getByRole("switch", { name: "Accept online orders" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    await user.click(tab("Hours"));
    expect(screen.queryByRole("button", { name: "Add opening window" })).toBeNull();
    await user.click(tab("Table booking"));
    expect(screen.getByRole("button", { name: "View booking setup" })).toBeInTheDocument();
  });

  it("a failed load shows an error with a retry instead of an empty form", async () => {
    const get = vi.spyOn(adminSettingsApi, "get").mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand."));
    vi.spyOn(adminNotificationApi, "preferences").mockResolvedValue([]);
    renderWithProviders(<SettingsBoard staff={staff} />);
    expect(await screen.findByRole("heading", { name: "Settings could not be loaded" }, LOADED)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Restaurant name/)).toBeNull();
    get.mockResolvedValue(view());
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText(/^Restaurant name/, {}, LOADED)).toHaveValue("Caffino Grand");
  });
});
