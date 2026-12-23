import { api } from "./api";

/**
 * Table booking API (Phase 7). Every limit (dates, group size, approval, seating areas, slot length)
 * comes from the restaurant's configuration through the API; nothing is hard-coded here.
 */

export type BookingInfo = {
  open: boolean;
  dates: string[];
  maxGuests: number | null;
  approvalAboveGuests: number | null;
  seatingAreas: string[];
  slotLengthMinutes: number | null;
  cancellationPolicy: string | null;
  cancellationCutoffMinutes: number | null;
  /**
   * What the tables set up in the admin can seat (active tables only; no codes or ids). Present while online
   * booking is open. largestGroup counts joined tables and never exceeds maxGuests.
   */
  seating?: { tables: number; largestTable: number; largestGroup: number } | null;
};

export type SeatingOption = { seatingArea: string | null; tables: number; seats: number; combined: boolean };

export type BookingSlotStatus = "AVAILABLE" | "NEEDS_APPROVAL" | "FULL";

export type BookingSlot = { startsAt: string; endsAt: string; status: BookingSlotStatus; options: SeatingOption[] };

export type Availability = {
  date: string;
  partySize: number;
  seatingArea: string | null;
  partyHallSuggested: boolean;
  /** False when no active table (or set of joinable tables) could seat this group at any time: the group size or area must change. */
  seatable?: boolean;
  slots: BookingSlot[];
};

export type TimelineEntry = { status: string; at: string; note: string | null };

export type CustomerBooking = {
  bookingNumber: number;
  status: string;
  startsAt: string;
  endsAt: string;
  partySize: number;
  seatingArea: string | null;
  occasion: string | null;
  specialRequest: string | null;
  guestName: string;
  guestPhone: string;
  tableCount: number;
  combinedTables: boolean;
  declinedReason: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  cancellation: { allowed: boolean; deadline: string | null; policy: string | null };
  venue: { name: string; address: string | null; phone: string | null; latitude: number | null; longitude: number | null };
  timeline: TimelineEntry[];
};

export type CreateBooking = {
  startsAt: string;
  partySize: number;
  seatingArea: string | null;
  guestName: string;
  occasion: string | null;
  specialRequest: string | null;
};

/** Occasions accepted by the API (labels only; no business data). */
export const OCCASIONS = ["Birthday", "Anniversary", "Business", "Family", "Date", "Other"] as const;

export const bookingApi = {
  info: () => api<BookingInfo>("GET", "/api/v1/public/table-booking"),
  availability: (date: string, guests: number, seating: string | null) =>
    api<Availability>("GET", `/api/v1/public/table-booking/availability?date=${date}&guests=${guests}${seating ? `&seating=${encodeURIComponent(seating)}` : ""}`),
  create: (b: CreateBooking) => api<CustomerBooking>("POST", "/api/v1/customers/me/table-bookings", b),
  get: (n: number) => api<CustomerBooking>("GET", `/api/v1/customers/me/table-bookings/${n}`),
  cancel: (n: number, reason?: string) => api<CustomerBooking>("POST", `/api/v1/customers/me/table-bookings/${n}/cancel`, { reason: reason ?? null }),
};

// ------------------------------------------------------------------ staff

export type BookingAction = "APPROVE" | "DECLINE" | "SEAT" | "COMPLETE" | "NO_SHOW" | "CANCEL";

export type AdminBooking = {
  bookingNumber: number;
  status: string;
  source: "ONLINE" | "PHONE" | "WALK_IN";
  startsAt: string;
  endsAt: string;
  guestName: string;
  guestPhone: string;
  partySize: number;
  seatingPreference: string | null;
  tables: string[];
  occasion: string | null;
  specialRequest: string | null;
  requiresApproval: boolean;
  declinedReason: string | null;
  cancellationReason: string | null;
  timeline: TimelineEntry[];
  allowedActions: BookingAction[];
};

export type BookingRange = "today" | "tomorrow" | "week" | "approval";

export type Requirement = { code: string; message: string };

export type AdminBookingList = {
  range: BookingRange;
  from: string;
  to: string | null;
  onlineOpen: boolean;
  missing: Requirement[];
  counts: { bookings: number; awaitingApproval: number; guests: number };
  bookings: AdminBooking[];
  capacity: { date: string; totalTables: number; slots: { startsAt: string; tablesInUse: number }[] };
  bookableDates: string[];
  seatingAreas: string[];
};

export type StaffBooking = {
  source: "PHONE" | "WALK_IN";
  guestName: string;
  phone: string;
  startsAt: string | null;
  partySize: number;
  seatingArea: string | null;
  occasion: string | null;
  specialRequest: string | null;
};

export type BookingSettings = {
  enabled: boolean;
  durationMinutes: number | null;
  turnoverBufferMinutes: number | null;
  advanceDays: number | null;
  maxGuests: number | null;
  approvalAboveGuests: number | null;
  gracePeriodMinutes: number | null;
  cancellationCutoffMinutes: number | null;
  cancellationPolicy: string | null;
};

export type HoursWindow = { dayOfWeek: number; opensAt: string; closesAt: string; closesNextDay: boolean };

export type RestaurantTable = {
  id: string;
  code: string;
  seatingArea: string | null;
  minCapacity: number;
  maxCapacity: number;
  combinable: boolean;
  active: boolean;
  sortOrder: number;
};

export type TableInput = Omit<RestaurantTable, "id">;

export type BookingSetup = {
  open: boolean;
  missing: Requirement[];
  settings: BookingSettings;
  hours: HoursWindow[];
  tables: RestaurantTable[];
  canEditSettings: boolean;
  canEditTables: boolean;
};

const A = "/api/v1/admin/table-bookings";

export const staffBookingApi = {
  list: (range: BookingRange) => api<AdminBookingList>("GET", `${A}?range=${range}`),
  slots: (date: string, guests: number, seating: string | null) =>
    api<{ date: string; partySize: number; slots: BookingSlot[] }>("GET",
      `${A}/slots?date=${date}&guests=${guests}${seating ? `&seating=${encodeURIComponent(seating)}` : ""}`),
  create: (b: StaffBooking) => api<AdminBooking>("POST", A, b),
  approve: (n: number) => api<AdminBooking>("POST", `${A}/${n}/approve`),
  decline: (n: number, reason: string) => api<AdminBooking>("POST", `${A}/${n}/decline`, { reason }),
  seat: (n: number) => api<AdminBooking>("POST", `${A}/${n}/seat`),
  complete: (n: number) => api<AdminBooking>("POST", `${A}/${n}/complete`),
  noShow: (n: number) => api<AdminBooking>("POST", `${A}/${n}/no-show`),
  cancel: (n: number, reason: string) => api<AdminBooking>("POST", `${A}/${n}/cancel`, { reason }),
  setup: () => api<BookingSetup>("GET", "/api/v1/admin/table-booking/setup"),
  saveSettings: (s: BookingSettings) => api<BookingSetup>("PUT", "/api/v1/admin/table-booking/settings", s),
  saveHours: (windows: HoursWindow[]) => api<BookingSetup>("PUT", "/api/v1/admin/table-booking/hours", { windows }),
  addTable: (t: TableInput) => api<BookingSetup>("POST", "/api/v1/admin/table-booking/tables", t),
  updateTable: (id: string, t: TableInput) => api<BookingSetup>("PUT", `/api/v1/admin/table-booking/tables/${id}`, t),
  /** Only a table that no booking has ever used can be deleted (409 TABLE_HAS_HISTORY otherwise: switch it off). */
  deleteTable: (id: string) => api<BookingSetup>("DELETE", `/api/v1/admin/table-booking/tables/${id}`),
};

export const BOOKING_STATUS_LABEL: Record<string, string> = {
  PENDING_APPROVAL: "Approval",
  CONFIRMED: "Confirmed",
  SEATED: "Seated",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  DECLINED: "Declined",
  NO_SHOW: "No-show",
};

export const SOURCE_LABEL: Record<AdminBooking["source"], string> = { ONLINE: "Online", PHONE: "Phone", WALK_IN: "Walk-in" };

/** "2 tables joined · Indoor" style description of a seating option. */
export function describeSeating(o: Pick<SeatingOption, "tables" | "seatingArea" | "combined">): string {
  const tables = o.combined ? `${o.tables} tables joined` : "1 table";
  return o.seatingArea ? `${o.seatingArea} · ${tables}` : tables;
}

/** Calendar file (.ics) for a booking, built in the browser. */
export function bookingIcs(b: Pick<CustomerBooking, "bookingNumber" | "startsAt" | "endsAt" | "partySize" | "venue">): string {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/[\\,;]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Caffino Grand//Table booking//EN",
    "BEGIN:VEVENT",
    `UID:table-booking-${b.bookingNumber}@caffinogrand`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(b.startsAt)}`,
    `DTEND:${stamp(b.endsAt)}`,
    `SUMMARY:${esc(`Table for ${b.partySize} at ${b.venue.name}`)}`,
    `DESCRIPTION:${esc(`Booking #${b.bookingNumber}`)}`,
    ...(b.venue.address ? [`LOCATION:${esc(b.venue.address)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}
