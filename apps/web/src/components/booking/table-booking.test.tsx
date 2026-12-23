import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BookingsBoard } from "@/app/admin/bookings/BookingsBoard";
import { BookTableView } from "@/app/book-a-table/BookTableView";
import type { StaffProfile } from "@/lib/auth";
import { bookingApi, bookingIcs, describeSeating, staffBookingApi, type AdminBooking, type AdminBookingList, type Availability, type BookingInfo } from "@/lib/bookings";
import { renderWithProviders } from "@/test/render";

/*
 * The booking page and the admin board load their data through (mocked) async API calls and then render
 * a large view. Alone that takes well under a second, but under the full parallel suite it can pass
 * findBy's 1 s default. These waits are still condition-based (they finish as soon as the element
 * appears); only the upper limit is longer. Phase 9.5 Step 4 test-reliability fix.
 */
const LOADED = { timeout: 10_000 };
const TEST_LIMIT = 20_000;

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => "/book-a-table" }));
vi.mock("@/hooks/useSiteData", () => ({
  useCustomerSession: () => ({ status: "signed-out", name: null }),
  useRestaurant: () => null,
}));

const TOMORROW = "2026-11-13";
const info = (over: Partial<BookingInfo> = {}): BookingInfo => ({
  open: true, dates: ["2026-11-12", TOMORROW], maxGuests: 12, approvalAboveGuests: null, seatingAreas: ["Indoor", "Patio"],
  slotLengthMinutes: 60, cancellationPolicy: null, cancellationCutoffMinutes: null, ...over,
});
const availability = (guests: number): Availability => ({
  date: "2026-11-12", partySize: guests, seatingArea: null, partyHallSuggested: false,
  slots: [
    { startsAt: "2026-11-12T13:30:00Z", endsAt: "2026-11-12T14:30:00Z", status: "AVAILABLE", options: [{ seatingArea: "Indoor", tables: 2, seats: 8, combined: true }] },
    { startsAt: "2026-11-12T14:30:00Z", endsAt: "2026-11-12T15:30:00Z", status: "FULL", options: [] },
  ],
});

beforeEach(() => {
  vi.restoreAllMocks();
  push.mockReset();
  sessionStorage.clear();
});

describe("booking helpers", () => {
  it("describes single and joined tables", () => {
    expect(describeSeating({ tables: 1, seatingArea: "Patio", combined: false })).toBe("Patio · 1 table");
    expect(describeSeating({ tables: 3, seatingArea: null, combined: true })).toBe("3 tables joined");
  });

  it("builds a calendar file with UTC times and no personal data", () => {
    const ics = bookingIcs({ bookingNumber: 42, startsAt: "2026-11-13T13:30:00Z", endsAt: "2026-11-13T14:30:00Z", partySize: 4,
      venue: { name: "Caffino Grand", address: null, phone: null, latitude: null, longitude: null } });
    expect(ics).toContain("DTSTART:20261113T133000Z");
    expect(ics).toContain("DTEND:20261113T143000Z");
    expect(ics).toContain("SUMMARY:Table for 4 at Caffino Grand");
    expect(ics).not.toContain("LOCATION");
    expect(ics).not.toMatch(/\+91/);
  });
});

describe("Book a Table page", () => {
  it("publishes nothing while booking is not configured", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info({ open: false, dates: [], maxGuests: null, seatingAreas: [] }));
    const avail = vi.spyOn(bookingApi, "availability");
    renderWithProviders(<BookTableView />);
    expect(await screen.findByText("Online table booking opens soon", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Contact us/ })).toHaveAttribute("href", "/contact");
    expect(avail).not.toHaveBeenCalled();
  }, TEST_LIMIT);

  it("offers joined tables for a large group and hides full slots from selection", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => availability(g));
    renderWithProviders(<BookTableView />);
    const slot = await screen.findByRole("radio", { name: /Available/ }, LOADED);
    expect(screen.getByRole("radio", { name: /Full/ })).toBeDisabled();
    await userEvent.click(slot);
    expect(screen.getByText(/2 tables joined together/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Confirm Booking/ })[0]).toBeEnabled();
  }, TEST_LIMIT);

  it("points groups above the maximum to the Party Hall with the date and guest count, without redirecting", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info({ maxGuests: 2 }));
    const avail = vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => availability(g));
    renderWithProviders(<BookTableView />);
    await screen.findByRole("radio", { name: /Available/ }, LOADED);
    avail.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /increase/i }));
    const link = await screen.findByRole("link", { name: /Party Hall/ }, LOADED);
    expect(link).toHaveAttribute("href", "/party-hall?date=2026-11-12&guests=3");
    expect(push).not.toHaveBeenCalled();
    expect(avail).not.toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: /Confirm Booking/ })[0]).toBeDisabled();
  }, TEST_LIMIT);

  it("asks a signed-out visitor to log in and keeps their choices", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => availability(g));
    const create = vi.spyOn(bookingApi, "create");
    renderWithProviders(<BookTableView />);
    await userEvent.click(await screen.findByRole("radio", { name: /Available/ }, LOADED));
    await userEvent.type(screen.getByLabelText(/Full name/), "Asha Rao");
    await userEvent.click(screen.getAllByRole("button", { name: /Confirm Booking/ })[0]);
    expect(push).toHaveBeenCalledWith("/login?next=%2Fbook-a-table");
    expect(create).not.toHaveBeenCalled();
    const draft = JSON.parse(sessionStorage.getItem("cg-booking-draft")!);
    expect(draft).toMatchObject({ slot: "2026-11-12T13:30:00Z", name: "Asha Rao", guests: 2 });
  }, TEST_LIMIT);
});

describe("Book a Table: progress, empty times and the booking bar", () => {
  const step = (name: RegExp) => within(screen.getByRole("navigation", { name: "Booking progress" })).getByText(name).closest("li")!;

  it("shows three steps and moves the current step as the visitor fills the form", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => availability(g));
    renderWithProviders(<BookTableView />);
    const slot = await screen.findByRole("radio", { name: /Available/ }, LOADED);
    expect(within(screen.getByRole("navigation", { name: "Booking progress" })).getAllByRole("listitem")).toHaveLength(3);
    expect(step(/^Date & guests/)).toHaveTextContent("(complete)");
    expect(step(/^Time/)).toHaveAttribute("aria-current", "step");
    expect(step(/^Your details/)).toHaveTextContent("(not started)");
    const bar = document.querySelector<HTMLElement>("[data-sticky-actions]")!;
    expect(bar).toHaveTextContent("Choose a time");
    expect(within(bar).getByRole("button", { name: /Confirm Booking/ })).toBeDisabled();

    await userEvent.click(slot);
    expect(step(/^Time/)).toHaveTextContent("(complete)");
    expect(step(/^Your details/)).toHaveAttribute("aria-current", "step");
    expect(bar).toHaveTextContent("Add your name");

    await userEvent.type(screen.getByLabelText(/Full name/), "Asha Rao");
    expect(step(/^Your details/)).toHaveTextContent("(complete)");
    expect(bar).toHaveTextContent("Ready to book");
    expect(within(bar).getByRole("button", { name: /Confirm Booking/ })).toBeEnabled();
  }, TEST_LIMIT);

  it("the booking bar is part of the page flow (sticky), so it cannot cover the form", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => availability(g));
    renderWithProviders(<BookTableView />);
    await screen.findByRole("radio", { name: /Available/ }, LOADED);
    const bar = document.querySelector<HTMLElement>("[data-sticky-actions]")!;
    expect(bar).toHaveClass("sticky");
    expect(bar).not.toHaveClass("fixed");
  }, TEST_LIMIT);

  it("a date with no times shows a friendly message and a way back to the dates, never invented times", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => ({ ...availability(g), slots: [] }));
    renderWithProviders(<BookTableView />);
    expect(await screen.findByText("No available times for this date", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByText("Please select another date to explore available booking times.")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Time" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Choose another date" }));
    expect(screen.getByRole("radiogroup", { name: "Date" }).querySelector('[aria-checked="true"]')).toHaveFocus();
    expect(screen.getAllByRole("button", { name: /Confirm Booking/ }).every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  }, TEST_LIMIT);

  it("with one bookable date there is no 'Choose another date' button", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info({ dates: ["2026-11-12"] }));
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => ({ ...availability(g), slots: [] }));
    renderWithProviders(<BookTableView />);
    expect(await screen.findByText("No available times for this date", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Choose another date" })).toBeNull();
  }, TEST_LIMIT);

  it("seating preference sits with date and guests and reloads the times", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    const avail = vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g, s) => ({ ...availability(g), seatingArea: s ?? null }));
    renderWithProviders(<BookTableView />);
    await screen.findByRole("radio", { name: /Available/ }, LOADED);
    const group = screen.getByRole("group", { name: /Seating preference/ });
    expect(group.closest("section")).toHaveAccessibleName(/Date & guests/);
    await userEvent.click(within(group).getByRole("button", { name: "Patio" }));
    await waitFor(() => expect(avail).toHaveBeenLastCalledWith("2026-11-12", 2, "Patio"), LOADED);
  }, TEST_LIMIT);

  it("the guest counter cannot go below one", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(info());
    vi.spyOn(bookingApi, "availability").mockImplementation(async (_d, g) => availability(g));
    renderWithProviders(<BookTableView />);
    await screen.findByRole("radio", { name: /Available/ }, LOADED);
    await userEvent.click(screen.getByRole("button", { name: "Decrease guests" }));
    expect(screen.getByRole("status", { name: "Guests" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "Decrease guests" })).toBeDisabled();
  }, TEST_LIMIT);
});

describe("admin bookings board", () => {
  const staff = (permissions: string[]): StaffProfile => ({ id: "u1", email: "m@caffino.test", fullName: "Manager", roles: ["MANAGER"], permissions } as unknown as StaffProfile);
  const row = (over: Partial<AdminBooking>): AdminBooking => ({
    bookingNumber: 7, status: "PENDING_APPROVAL", source: "ONLINE", startsAt: "2026-11-12T13:30:00Z", endsAt: "2026-11-12T14:30:00Z",
    guestName: "Asha Rao", guestPhone: "+919876543210", partySize: 9, seatingPreference: null, tables: [], occasion: null,
    specialRequest: null, requiresApproval: true, declinedReason: null, cancellationReason: null, timeline: [], allowedActions: [], ...over,
  });
  const list = (bookings: AdminBooking[], over: Partial<AdminBookingList> = {}): AdminBookingList => ({
    range: "today", from: "2026-11-12", to: "2026-11-12", onlineOpen: true, missing: [], counts: { bookings: bookings.length, awaitingApproval: 1, guests: 9 },
    bookings, capacity: { date: "2026-11-12", totalTables: 3, slots: [{ startsAt: "2026-11-12T13:30:00Z", tablesInUse: 2 }] },
    bookableDates: ["2026-11-12"], seatingAreas: [], ...over,
  });

  it("shows only the actions the API allows and approves", async () => {
    vi.spyOn(staffBookingApi, "list").mockResolvedValue(list([
      row({ allowedActions: ["APPROVE", "DECLINE", "CANCEL"] }),
      row({ bookingNumber: 8, status: "CONFIRMED", requiresApproval: false, allowedActions: ["SEAT", "CANCEL"], tables: ["T1"] }),
    ]));
    const approve = vi.spyOn(staffBookingApi, "approve").mockResolvedValue(row({ status: "CONFIRMED", tables: ["T1", "T2"] }));
    renderWithProviders(<BookingsBoard staff={staff(["table_bookings.view", "table_bookings.manage"])} />);
    expect((await screen.findAllByRole("button", { name: "Approve" })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Seat" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
    expect(screen.getByRole("meter", { name: /2 of 3 tables/ })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    await waitFor(() => expect(approve).toHaveBeenCalledWith(7), LOADED);
  }, TEST_LIMIT);

  it("hides every change for view-only staff and explains what online booking still needs", async () => {
    vi.spyOn(staffBookingApi, "list").mockResolvedValue(list([row({ allowedActions: [] })], {
      onlineOpen: false, missing: [{ code: "TABLES", message: "No active tables are set up." }],
    }));
    renderWithProviders(<BookingsBoard staff={staff(["table_bookings.view"])} />);
    expect(await screen.findByText("No active tables are set up.", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Walk-in/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  }, TEST_LIMIT);
});
