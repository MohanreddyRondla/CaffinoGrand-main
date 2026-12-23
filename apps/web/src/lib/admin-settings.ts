import { api } from "@/lib/api";

/**
 * Admin settings API (Phase 10). `null` always means "not set by the owner yet"; the screen never
 * fills in a value of its own. Every change sends back the `version` the screen was loaded with, so
 * a save based on out-of-date settings is refused instead of overwriting someone else's change.
 * No credential is ever part of these types.
 */

export type HoursWindow = { dayOfWeek: number; opensAt: string; closesAt: string; closesNextDay: boolean };

export type SettingsProfile = {
  name: string; legalName: string | null; gstin: string | null; addressLine1: string | null; addressLine2: string | null;
  city: string | null; state: string | null; postalCode: string | null; phone: string | null; whatsapp: string | null;
  email: string | null; latitude: string | null; longitude: string | null; timezone: string; currency: string;
};

export type SettingsOrdering = {
  acceptingOrders: boolean; selfPickupEnabled: boolean; driveInEnabled: boolean; deliveryEnabled: boolean;
  defaultPrepTimeMinutes: number | null; pickupSlotIntervalMinutes: number | null; maxScheduleDaysAhead: number | null; minOrderAmount: string | null;
};

export type PackagingType = "NONE" | "FLAT_PER_ORDER" | "PER_ITEM";

export type SettingsCharges = { taxRatePercent: string | null; pricesIncludeTax: boolean | null; packagingChargeType: PackagingType | null; packagingChargeValue: string | null };

export type SettingsPayments = {
  onlinePaymentEnabled: boolean; payAtPickupEnabled: boolean; codEnabled: boolean;
  provider: string; mode: "TEST" | "LIVE" | null; providerConfigured: boolean; onlinePaymentLive: boolean; livePaymentsApproved: boolean;
};

export type SettingsTableBooking = {
  enabled: boolean; openToCustomers: boolean; missing: string[]; durationMinutes: number | null; maxGuests: number | null;
  approvalAboveGuests: number | null; advanceDays: number | null; tables: number; hoursWindows: number;
};

export type SettingsPartyHall = {
  openToCustomers: boolean; missing: string[]; hallName: string | null; minGuests: number | null; maxGuests: number | null;
  packages: number; slots: number; advanceType: "PERCENT" | "FIXED" | null; advanceValue: string | null; holdHours: number | null;
};

export type SettingsChannels = { inApp: boolean; sms: boolean; smsProvider: string; email: boolean; whatsapp: boolean };

export type SettingsPolicies = { refundPolicy: string | null; termsText: string | null; privacyPolicy: string | null };

export type SettingsView = {
  version: number;
  canEdit: boolean;
  profile: SettingsProfile;
  restaurantHours: HoursWindow[];
  orderingHours: HoursWindow[];
  ordering: SettingsOrdering;
  charges: SettingsCharges;
  payments: SettingsPayments;
  tableBooking: SettingsTableBooking;
  partyHall: SettingsPartyHall;
  channels: SettingsChannels;
  policies: SettingsPolicies;
};

export type ProfileInput = {
  name: string; legalName: string; gstin: string; addressLine1: string; addressLine2: string; city: string; state: string;
  postalCode: string; phone: string; whatsapp: string; email: string; latitude: number | null; longitude: number | null;
};

export type OrderingInput = {
  acceptingOrders: boolean; selfPickupEnabled: boolean; driveInEnabled: boolean; defaultPrepTimeMinutes: number | null;
  pickupSlotIntervalMinutes: number | null; maxScheduleDaysAhead: number | null; minOrderAmount: string;
};

export type ChargesInput = { taxRatePercent: string; pricesIncludeTax: boolean | null; packagingChargeType: PackagingType | ""; packagingChargeValue: string };

export type HoursService = "restaurant" | "ordering";

const BASE = "/api/v1/admin/settings";

export const adminSettingsApi = {
  get: () => api<SettingsView>("GET", BASE),
  saveProfile: (version: number, body: ProfileInput) => api<SettingsView>("PUT", `${BASE}/profile`, { version, ...body }),
  saveHours: (version: number, service: HoursService, windows: HoursWindow[]) => api<SettingsView>("PUT", `${BASE}/hours/${service}`, { version, windows }),
  saveOrdering: (version: number, body: OrderingInput) => api<SettingsView>("PUT", `${BASE}/ordering`, { version, ...body }),
  saveCharges: (version: number, body: ChargesInput) => api<SettingsView>("PUT", `${BASE}/charges`, { version, ...body }),
  savePayments: (version: number, body: { onlinePaymentEnabled: boolean; payAtPickupEnabled: boolean }) =>
    api<SettingsView>("PUT", `${BASE}/payments`, { version, ...body }),
  savePolicies: (version: number, body: { refundPolicy: string; termsText: string; privacyPolicy: string }) =>
    api<SettingsView>("PUT", `${BASE}/policies`, { version, ...body }),
};

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** "11:00:00" → "11:00" for time inputs. */
export const hhmm = (time: string) => time.slice(0, 5);
