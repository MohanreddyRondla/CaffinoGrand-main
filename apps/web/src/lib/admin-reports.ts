import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/admin-customers";

/**
 * Reports and the live overview (Phase 10). Every figure is computed by the API from real orders,
 * bookings, enquiries, payments and refunds; the browser only formats it. Amounts are decimal strings.
 * Definitions: docs/REPORTS.md.
 */

export type ReportRange = "TODAY" | "YESTERDAY" | "LAST_7_DAYS" | "LAST_30_DAYS" | "CUSTOM";

export type ReportPeriod = { range: ReportRange; from: string; to: string; days: number; timezone: string };

export type Breakdown = { key: string; count: number; amount: string };

export type DailySales = { date: string; orders: number; netSales: string; collected: string; refunds: string };

export type SalesReport = {
  orders: number; billedOrders: number; grossSales: string; discounts: string; netSales: string; collected: string; refunds: string;
  netCollected: string; averageOrderValue: string | null; byOrderType: Breakdown[]; byPaymentMethod: Breakdown[]; daily: DailySales[];
};

export type DishSales = { name: string; category: string; quantity: number; sales: string };

export type OrderReport = {
  orders: number; completed: number; cancelled: number; rejected: number; inProgress: number;
  byStatus: { status: string; count: number }[]; byPickupType: Breakdown[]; averageOrderValue: string | null; popularDishes: DishSales[];
};

export type MenuReport = {
  bestSellers: DishSales[]; itemsSold: number; byCategory: Breakdown[];
  noSales: { name: string; category: string; available: boolean }[]; noSalesTotal: number;
};

export type TableBookingReport = {
  bookings: number; pendingApproval: number; confirmed: number; seated: number; completed: number; cancelled: number; declined: number;
  noShow: number; guests: number; guestsServed: number; daily: { date: string; bookings: number; guests: number }[];
};

export type PartyHallReport = {
  enquiries: number; newEnquiries: number; quotationsSent: number; datesHeld: number; confirmed: number; completed: number; lost: number;
  received: string; outstanding: string; outstandingEvents: number;
};

export type PaymentReport = {
  successful: number; successfulAmount: string; failed: number; pending: number; refunds: number; refundAmount: string;
  refundsPending: number; refundsFailed: number; byMethod: Breakdown[];
  reconciliation: { lastRunAt: string | null; lastRunIssues: number | null; providerReachable: boolean | null; runsWithIssues: number };
};

export type Reports = {
  period: ReportPeriod;
  sales: SalesReport;
  orders: OrderReport;
  menu: MenuReport;
  tableBookings: TableBookingReport;
  partyHall: PartyHallReport;
  /** Null for staff without payments.view. */
  payments: PaymentReport | null;
};

export type DashboardOrder = { orderNumber: number; status: string; fulfilmentType: string; total: string; paymentStatus: string; itemCount: number; placedAt: string };
export type DashboardBooking = { bookingNumber: number; startsAt: string; partySize: number; status: string; guestName: string };
export type DashboardEnquiry = { enquiryNumber: number; eventDate: string; eventType: string; guestCount: number; status: string; createdAt: string };

/** A section the staff member may not see is null (the screen then shows no figure), never zero. */
export type Dashboard = {
  businessDate: string;
  timezone: string;
  generatedAt: string;
  ordersToday: number | null;
  activeOrders: number | null;
  revenueToday: string | null;
  collectedToday: string | null;
  refundedToday: string | null;
  tableBookingsToday: number | null;
  bookingsAwaitingApproval: number | null;
  guestsToday: number | null;
  openHallEnquiries: number | null;
  liveOrders: DashboardOrder[] | null;
  todaysBookings: DashboardBooking[] | null;
  hallEnquiries: DashboardEnquiry[] | null;
};

export type ReportQuery = { range: ReportRange; from?: string; to?: string };

export type ExportKind = "SALES" | "ORDERS" | "MENU" | "TABLE_BOOKINGS" | "PARTY_HALL" | "PAYMENTS";

function search(q: ReportQuery): string {
  const s = new URLSearchParams({ range: q.range });
  if (q.range === "CUSTOM") {
    if (q.from) s.set("from", q.from);
    if (q.to) s.set("to", q.to);
  }
  return s.toString();
}

export const adminReportApi = {
  reports: (q: ReportQuery) => api<Reports>("GET", `/api/v1/admin/reports?${search(q)}`),
  dashboard: () => api<Dashboard>("GET", "/api/v1/admin/dashboard"),
  /** Built on the server for the same period and rules as the screen. */
  exportCsv: (report: ExportKind, q: ReportQuery, period: ReportPeriod) =>
    downloadCsv(`/api/v1/admin/reports/export.csv?report=${report}&${search(q)}`,
      `caffino-grand-${report.toLowerCase().replaceAll("_", "-")}-${period.from}${period.to === period.from ? "" : `-to-${period.to}`}.csv`),
};

export const PICKUP_LABEL: Record<string, string> = { SELF_PICKUP: "Self pickup", DRIVE_IN: "Drive-in pickup", DELIVERY: "Delivery" };

export const METHOD_LABEL: Record<string, string> = {
  RAZORPAY: "Online (UPI, cards, net banking)", CASH: "Cash at pickup", UPI_AT_COUNTER: "UPI at the counter",
  UPI_MANUAL: "UPI (party hall)", BANK_TRANSFER: "Bank transfer (party hall)", CARD_AT_COUNTER: "Card at the counter (party hall)",
};
