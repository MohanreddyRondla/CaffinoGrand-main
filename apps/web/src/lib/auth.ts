import { api } from "@/lib/api";

/** Typed calls for the authentication endpoints (apps/api … /auth). */

export type OtpRequested = { maskedPhone: string; expiresInSeconds: number; resendAfterSeconds: number };

export type CustomerProfile = {
  id: string;
  phone: string;
  fullName: string | null;
  email: string | null;
  vehicleNumber: string | null;
  vehicleDescription: string | null;
  memberSince: string;
};

export type StaffProfile = {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
};

export const customerAuth = {
  requestOtp: (phone: string) => api<OtpRequested>("POST", "/api/v1/auth/customer/request-otp", { phone }),
  verifyOtp: (phone: string, code: string) =>
    api<{ customer: CustomerProfile; newCustomer: boolean }>("POST", "/api/v1/auth/customer/verify-otp", { phone, code }),
  me: () => api<CustomerProfile>("GET", "/api/v1/auth/customer/me"),
  logout: () => api<void>("POST", "/api/v1/auth/customer/logout"),
};

export const staffAuth = {
  login: (email: string, password: string) => api<StaffProfile>("POST", "/api/v1/auth/staff/login", { email, password }),
  me: () => api<StaffProfile>("GET", "/api/v1/auth/staff/me"),
  logout: () => api<void>("POST", "/api/v1/auth/staff/logout"),
};

/** Only allow same-site relative redirects after login (prevents open redirects). */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/** Keeps digits only, without a leading +91 / 91 / 0. */
export function cleanIndianMobile(input: string): string {
  let digits = input.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length > 10 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function isValidIndianMobile(digits: string): boolean {
  return /^[6-9]\d{9}$/.test(digits);
}
