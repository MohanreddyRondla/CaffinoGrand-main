import { api } from "./api";
import type { CustomerProfile } from "./auth";
import type { Address, BookingHistory, NotificationPreference, OrderSummary } from "./types";

/** Authenticated calls for the logged-in customer's own data (/api/v1/customers/me). */

export type ProfileUpdate = Partial<Pick<CustomerProfile, "fullName" | "email" | "vehicleNumber" | "vehicleDescription">>;

export type NewAddress = {
  label?: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
};

export const customerApi = {
  profile: () => api<CustomerProfile>("GET", "/api/v1/customers/me"),
  updateProfile: (changes: ProfileUpdate) => api<CustomerProfile>("PATCH", "/api/v1/customers/me", changes),
  addresses: () => api<Address[]>("GET", "/api/v1/customers/me/addresses"),
  addAddress: (address: NewAddress) => api<Address>("POST", "/api/v1/customers/me/addresses", address),
  deleteAddress: (id: string) => api<void>("DELETE", `/api/v1/customers/me/addresses/${id}`),
  makeDefaultAddress: (id: string) => api<Address>("PUT", `/api/v1/customers/me/addresses/${id}/default`, {}),
  orders: () => api<OrderSummary[]>("GET", "/api/v1/customers/me/orders"),
  bookings: () => api<BookingHistory>("GET", "/api/v1/customers/me/bookings"),
  preferences: () => api<NotificationPreference[]>("GET", "/api/v1/customers/me/notification-preferences"),
  updatePreferences: (changes: NotificationPreference[]) =>
    api<NotificationPreference[]>("PUT", "/api/v1/customers/me/notification-preferences", changes),
};
