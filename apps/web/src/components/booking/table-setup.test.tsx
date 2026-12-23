import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SetupDrawer } from "@/app/admin/bookings/SetupDrawer";
import { BookTableView } from "@/app/book-a-table/BookTableView";
import { ApiError } from "@/lib/api";
import { bookingApi, staffBookingApi, type Availability, type BookingInfo, type BookingSetup, type RestaurantTable } from "@/lib/bookings";
import { renderWithProviders } from "@/test/render";

/*
 * The tables set up in the admin are the tables customers are offered. These tests cover the two screens on
 * either side of that: the admin setup drawer (what is configured, why customers may not see it yet, delete)
 * and the customer page (what the configured tables can seat, and a group no table can seat).
 */
const LOADED = { timeout: 10_000 };
const TEST_LIMIT = 20_000;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/book-a-table" }));
vi.mock("@/hooks/useSiteData", () => ({ useCustomerSession: () => ({ status: "signed-out", name: null }), useRestaurant: () => null }));

const table = (code: string, seats: number, active = true): RestaurantTable =>
  ({ id: `id-${code}`, code, seatingArea: null, minCapacity: 1, maxCapacity: seats, combinable: false, active, sortOrder: 1 });
const settings = { enabled: true, durationMinutes: null, turnoverBufferMinutes: null, advanceDays: null, maxGuests: null, approvalAboveGuests: null, gracePeriodMinutes: null, cancellationCutoffMinutes: null, cancellationPolicy: null };
const setup = (over: Partial<BookingSetup> = {}): BookingSetup => ({
  open: false,
  missing: [
    { code: "DURATION", message: "Booking duration (slot length) is not set." },
    { code: "TURNOVER_BUFFER", message: "Turnover time between bookings is not set (it can be 0)." },
    { code: "ADVANCE_DAYS", message: "How many days ahead bookings open is not set." },
    { code: "MAX_GUESTS", message: "Maximum guests per booking is not set." },
  ],
  settings, hours: [{ dayOfWeek: 1, opensAt: "11:00:00", closesAt: "22:00:00", closesNextDay: false }],
  tables: [table("T1", 2), table("T2", 4), table("T3", 6), table("T4", 4, false)],
  canEditSettings: true, canEditTables: true, ...over,
} as BookingSetup);
const openSetup = (over: Partial<BookingSetup> = {}) => setup({ open: true, missing: [], settings: { ...settings, durationMinutes: 60, turnoverBufferMinutes: 0, advanceDays: 7, maxGuests: 10 }, ...over });

beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

describe("Admin booking setup: tables", () => {
  it("says plainly that customers cannot book yet, and what is still missing, even though tables exist", async () => {
    vi.spyOn(staffBookingApi, "setup").mockResolvedValue(setup());
    renderWithProviders(<SetupDrawer open onClose={() => {}} onChanged={() => {}} />);
    const status = await screen.findByRole("status", {}, LOADED);
    expect(within(status).getByText("Not open yet")).toBeInTheDocument();
    expect(within(status).getByText("Customers cannot book a table yet.")).toBeInTheDocument();
    for (const m of ["Booking duration (slot length) is not set.", "Maximum guests per booking is not set."]) expect(within(status).getByText(m)).toBeInTheDocument();
    // The tables are there, counted, and marked as not yet offered.
    expect(screen.getByText("3 of 4 tables are active")).toBeInTheDocument();
    expect(screen.getByText(/the largest seats 6\./)).toBeInTheDocument();
    expect(screen.getByText(/They will be offered to customers once online booking is open/)).toBeInTheDocument();
    expect(screen.getAllByText("Active")).toHaveLength(3);
    expect(screen.getAllByText("Off")).toHaveLength(1);
  }, TEST_LIMIT);

  it("when open, says the tables are offered to customers now", async () => {
    vi.spyOn(staffBookingApi, "setup").mockResolvedValue(openSetup());
    renderWithProviders(<SetupDrawer open onClose={() => {}} onChanged={() => {}} />);
    const status = await screen.findByRole("status", {}, LOADED);
    expect(within(status).getByText("Open to customers")).toBeInTheDocument();
    expect(screen.getByText(/Customers are offered these tables now\./)).toBeInTheDocument();
    expect(screen.queryByText("Customers cannot book a table yet.")).toBeNull();
  }, TEST_LIMIT);

  it("adding a table while booking is closed says it is saved and that booking is still closed", async () => {
    vi.spyOn(staffBookingApi, "setup").mockResolvedValue(setup({ tables: [] }));
    const add = vi.spyOn(staffBookingApi, "addTable").mockResolvedValue(setup({ tables: [table("T1", 2)] }));
    const changed = vi.fn();
    renderWithProviders(<SetupDrawer open onClose={() => {}} onChanged={changed} />);
    expect(await screen.findByText("No tables yet. Add at least one for online booking to open.", {}, LOADED)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/^Table code/), "t1");
    await userEvent.click(screen.getByRole("button", { name: "Add table" }));
    await waitFor(() => expect(add).toHaveBeenCalledWith(expect.objectContaining({ code: "t1", maxCapacity: 2, active: true })));
    expect(await screen.findByText(/Table T1 added\. Online booking is still closed: 4 more things to set/, {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText("1 of 1 table is active")).toBeInTheDocument();
    expect(changed).toHaveBeenCalled();
  }, TEST_LIMIT);

  it("deletes a table only after confirmation", async () => {
    vi.spyOn(staffBookingApi, "setup").mockResolvedValue(openSetup());
    const del = vi.spyOn(staffBookingApi, "deleteTable").mockResolvedValue(openSetup({ tables: [table("T1", 2), table("T2", 4), table("T3", 6)] }));
    renderWithProviders(<SetupDrawer open onClose={() => {}} onChanged={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete table T4" }, LOADED));
    const dialog = within(screen.getByRole("dialog", { name: "Delete table T4?" }));
    expect(del).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Keep table" }));
    expect(del).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete table T4" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Delete table T4?" })).getByRole("button", { name: "Delete table" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("id-T4"));
    expect(await screen.findByText("Table T4 deleted.", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText("3 of 3 tables are active")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete table T4" })).toBeNull();
  }, TEST_LIMIT);

  it("explains when a table cannot be deleted because bookings have used it, and keeps it", async () => {
    vi.spyOn(staffBookingApi, "setup").mockResolvedValue(openSetup());
    vi.spyOn(staffBookingApi, "deleteTable").mockRejectedValue(new ApiError(409, "TABLE_HAS_HISTORY",
      "This table has been used for bookings, so it is kept for their records. Switch it off instead; it will no longer be offered."));
    renderWithProviders(<SetupDrawer open onClose={() => {}} onChanged={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete table T2" }, LOADED));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Delete table T2?" })).getByRole("button", { name: "Delete table" }));
    expect(await screen.findByText(/Switch it off instead/, {}, LOADED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete table T2" })).toBeInTheDocument();
    expect(screen.getByText("3 of 4 tables are active")).toBeInTheDocument();
  }, TEST_LIMIT);

  it("a manager without table rights sees the tables but cannot add, edit or delete", async () => {
    vi.spyOn(staffBookingApi, "setup").mockResolvedValue(openSetup({ canEditTables: false, canEditSettings: false }));
    renderWithProviders(<SetupDrawer open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText("3 of 4 tables are active", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete table/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add table" })).toBeNull();
  }, TEST_LIMIT);
});

describe("Book a Table page: the configured tables", () => {
  const info = (over: Partial<BookingInfo> = {}): BookingInfo => ({
    open: true, dates: ["2026-11-12", "2026-11-13"], maxGuests: 10, approvalAboveGuests: null, seatingAreas: [],
    slotLengthMinutes: 60, cancellationPolicy: null, cancellationCutoffMinutes: null, seating: { tables: 3, largestTable: 6, largestGroup: 6 }, ...over,
  });
  const slots = (guests: number, status: "AVAILABLE" | "FULL", seatable: boolean): Availability => ({
    date: "2026-11-12", partySize: guests, seatingArea: null, partyHallSuggested: false, seatable,
    slots: [{ startsAt: "2026-11-12T13:30:00Z", endsAt: "2026-11-12T14:30:00Z", status, options: status === "FULL" ? [] : [{ seatingArea: null, tables: 1, seats: guests <= 2 ? 2 : guests <= 4 ? 4 : 6, combined: false }] }],
  });

  it("describes what the restaurant's tables can seat, from the server's summary", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => slots(g, "AVAILABLE", true));
    renderWithProviders(<BookTableView />);
    expect(await screen.findByText(/3 tables can be booked online; the largest seats 6\./, {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText(/For more than 6 guests, send a Party Hall enquiry\./)).toBeInTheDocument();
  }, TEST_LIMIT);

  it("mentions joined tables only when they seat more than the largest table", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info({ seating: { tables: 4, largestTable: 4, largestGroup: 10 } }));
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => slots(g, "AVAILABLE", true));
    renderWithProviders(<BookTableView />);
    expect(await screen.findByText(/4 tables can be booked online; the largest seats 4; groups of up to 10 are seated at joined tables when available\./, {}, LOADED)).toBeInTheDocument();
  }, TEST_LIMIT);

  it("says a group cannot be seated at any time instead of suggesting another date", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => (g >= 7 ? slots(g, "FULL", false) : slots(g, "AVAILABLE", true)));
    renderWithProviders(<BookTableView />);
    await screen.findByRole("radio", { name: /Available/ }, LOADED);
    const more = screen.getByRole("button", { name: /Increase|more guest|Add a guest/i });
    for (let i = 0; i < 5; i++) await userEvent.click(more); // 2 → 7 guests
    expect(await screen.findByText(/We don't have a table for 7 guests\./, {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText(/Online we can seat up to 6 together\./)).toBeInTheDocument();
    expect(screen.queryByText(/All tables are taken on this date/)).toBeNull();
  }, TEST_LIMIT);

  it("still says the date is full when the tables exist but are all taken", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => slots(g, "FULL", true));
    renderWithProviders(<BookTableView />);
    expect(await screen.findByText(/All tables are taken on this date\./, {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByText(/We don't have a table/)).toBeNull();
  }, TEST_LIMIT);
});
