import { api, ApiError, apiBaseUrl } from "@/lib/api";

/**
 * Admin customer directory (Phase 10). Read-only: staff can look up customers and their history,
 * nothing here changes a customer. Lists are searched, sorted and paged on the server.
 */

export type CustomerRow = {
  id: string;
  name: string | null;
  phone: string;
  registeredAt: string;
  orders: number;
  tableBookings: number;
  hallEnquiries: number;
  lastActivityAt: string | null;
  /** Money received on the customer's food orders, less refunds ("800.00"). */
  totalSpent: string;
};

export type CustomerPage = { customers: CustomerRow[]; page: number; size: number; totalPages: number; total: number };

export type CustomerAddress = {
  label: string | null; line1: string; line2: string | null; landmark: string | null; city: string; state: string; postalCode: string; isDefault: boolean;
};

export type CustomerDetail = {
  id: string;
  name: string | null;
  phone: string;
  phoneVerifiedAt: string | null;
  email: string | null;
  status: "ACTIVE" | "DISABLED" | "LOCKED";
  registeredAt: string;
  lastSignInAt: string | null;
  vehicleNumber: string | null;
  vehicleDescription: string | null;
  orders: number;
  tableBookings: number;
  hallEnquiries: number;
  lastActivityAt: string | null;
  totalSpent: string;
  addresses: CustomerAddress[];
};

export type CustomerOrder = { orderNumber: number; placedAt: string; status: string; fulfilmentType: string; total: string; paymentStatus: string; paymentMethod: string };
export type CustomerTableBooking = { bookingNumber: number; startsAt: string; partySize: number; status: string; source: string };
export type CustomerHallEnquiry = {
  enquiryNumber: number; eventDate: string; eventType: string; guestCount: number; status: string; quotedAmount: string | null; advancePaid: string | null; createdAt: string;
};
export type CustomerPayment = {
  kind: "ORDER" | "PARTY_HALL"; reference: number; purpose: string; method: string; status: string; amount: string; refunded: string; at: string;
};

export type HistoryPage<T> = { rows: T[]; page: number; size: number; totalPages: number; total: number };

export type CustomerFilter = "ALL" | "ORDERED" | "BOOKED" | "NO_ACTIVITY";
export type CustomerSort = "REGISTERED" | "NAME" | "ORDERS" | "SPENT" | "LAST_ACTIVITY";

const BASE = "/api/v1/admin/customers";

export const adminCustomerApi = {
  list: (q: { q?: string; filter?: CustomerFilter; sort?: CustomerSort; page?: number; size?: number }) => {
    const search = new URLSearchParams();
    if (q.q) search.set("q", q.q);
    if (q.filter && q.filter !== "ALL") search.set("filter", q.filter);
    if (q.sort) search.set("sort", q.sort);
    search.set("page", String(q.page ?? 0));
    search.set("size", String(q.size ?? 25));
    return api<CustomerPage>("GET", `${BASE}?${search}`);
  },
  detail: (id: string) => api<CustomerDetail>("GET", `${BASE}/${id}`),
  orders: (id: string, page: number) => api<HistoryPage<CustomerOrder>>("GET", `${BASE}/${id}/orders?page=${page}`),
  tableBookings: (id: string, page: number) => api<HistoryPage<CustomerTableBooking>>("GET", `${BASE}/${id}/table-bookings?page=${page}`),
  hallEnquiries: (id: string, page: number) => api<HistoryPage<CustomerHallEnquiry>>("GET", `${BASE}/${id}/hall-enquiries?page=${page}`),
  payments: (id: string, page: number) => api<HistoryPage<CustomerPayment>>("GET", `${BASE}/${id}/payments?page=${page}`),
  /** Owner only (customers.export). The file is built on the server; the browser only saves it. */
  exportCsv: () => downloadCsv(`${BASE}/export.csv`, `caffino-grand-customers-${new Date().toISOString().slice(0, 10)}.csv`),
};

/**
 * Downloads a CSV the API generated (session cookie, no CSRF needed for GET) and hands it to the
 * browser as a file. Errors arrive in the usual JSON envelope and are thrown as {@link ApiError}.
 */
export async function downloadCsv(path: string, filename: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, { credentials: "include", cache: "no-store", headers: { Accept: "text/csv, application/json" } });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand. Check your connection and try again.");
  }
  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let message = res.status === 403 ? "You do not have access to this export." : "The export could not be created. Please try again.";
    try {
      const body = (await res.json()) as { error?: { code: string; message: string } };
      if (body.error) { code = body.error.code; message = body.error.message; }
    } catch {
      // not JSON: keep the generic message
    }
    throw new ApiError(res.status, code, message);
  }
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
