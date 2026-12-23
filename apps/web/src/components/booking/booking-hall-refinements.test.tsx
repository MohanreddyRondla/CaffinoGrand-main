import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BookTableView } from "@/app/book-a-table/BookTableView";
import { BookingConfirmedView } from "@/app/bookings/[bookingNumber]/BookingConfirmedView";
import { EnquiryView } from "@/app/party-hall/enquiries/[enquiryNumber]/EnquiryView";
import { PartyHallView } from "@/app/party-hall/PartyHallView";
import { VerifiedPhone } from "@/components/auth/VerifiedPhone";
import { FormStep } from "@/components/ui/FormStep";
import { bookingApi, type Availability, type BookingInfo, type CustomerBooking } from "@/lib/bookings";
import { customerApi } from "@/lib/customer-api";
import * as hall from "@/lib/party-hall";
import { hallApi, type CustomerEnquiry, type HallInfo } from "@/lib/party-hall";
import { statusInfo } from "@/lib/status";
import { renderWithProviders } from "@/test/render";

// Phase 9.5 Step 5: table booking and party hall presentation. All API calls are mocked; nothing
// touches a database.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/book-a-table" }));
vi.mock("@/hooks/useSiteData", () => ({
  useCustomerSession: () => ({ status: "signed-in", name: "Asha" }),
  useRestaurant: () => null,
}));

const LOADED = { timeout: 10_000 };
const LIMIT = 20_000;
const profile = { id: "c1", phone: "+919876543210", fullName: null, email: null, vehicleNumber: null, vehicleDescription: null, memberSince: "2026-11-01" };

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("shared form pieces", () => {
  it("FormStep: the number becomes a tick and the heading says (complete)", () => {
    const { rerender } = render(<FormStep n={2} title="Time">x</FormStep>);
    expect(screen.getByRole("heading", { name: "Time" })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    rerender(<FormStep n={2} title="Time" done>x</FormStep>);
    expect(screen.getByRole("heading", { name: /^Time\s*\(complete\)$/ })).toBeInTheDocument();
    expect(screen.queryByText("2")).toBeNull();
  });

  it("VerifiedPhone: the verified number as text, or how it will be verified", () => {
    const { rerender } = render(<VerifiedPhone phone="+919876543210" />);
    expect(screen.getByText(/98765 43210/)).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    rerender(<VerifiedPhone phone={null} action="confirm" />);
    expect(screen.getByText(/with a one-time code when you confirm/)).toBeInTheDocument();
  });
});

describe("customer booking wording", () => {
  it("uses plain words for review and attendance; staff wording is unchanged", () => {
    expect(statusInfo("tableBooking", "PENDING_APPROVAL", "customer").label).toBe("Pending review");
    expect(statusInfo("tableBooking", "NO_SHOW", "customer").label).toBe("Not attended");
    expect(statusInfo("tableBooking", "PENDING_APPROVAL").label).toBe("Approval");
  });
});

const bookingInfo: BookingInfo = {
  open: true, dates: ["2026-11-12", "2026-11-13"], maxGuests: 12, approvalAboveGuests: null, seatingAreas: ["Indoor"],
  slotLengthMinutes: 60, cancellationPolicy: null, cancellationCutoffMinutes: null,
};
const availability: Availability = {
  date: "2026-11-12", partySize: 2, seatingArea: null, partyHallSuggested: false,
  slots: [
    { startsAt: "2026-11-12T13:30:00Z", endsAt: "2026-11-12T14:30:00Z", status: "AVAILABLE", options: [{ seatingArea: "Indoor", tables: 1, seats: 4, combined: false }] },
    { startsAt: "2026-11-12T14:30:00Z", endsAt: "2026-11-12T15:30:00Z", status: "FULL", options: [] },
  ],
};

describe("Book a Table", () => {
  it("shows progress, the verified number, and a full slot that is clearly unavailable", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(bookingInfo);
    vi.spyOn(bookingApi, "availability").mockResolvedValue(availability);
    vi.spyOn(customerApi, "profile").mockResolvedValue(profile);
    renderWithProviders(<BookTableView />);
    const open = await screen.findByRole("radio", { name: /Available/ }, LOADED);
    expect(screen.getByRole("heading", { name: /^Date & guests\s*\(complete\)$/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Time" })).toBeInTheDocument(); // not chosen yet
    const full = screen.getByRole("radio", { name: /Full/ });
    expect(full).toBeDisabled();
    expect(full.querySelector("span")).toHaveClass("line-through");
    expect(await screen.findByText("Verified", {}, LOADED)).toBeInTheDocument();
    await userEvent.click(open);
    expect(screen.getByRole("heading", { name: /^Time\s*\(complete\)$/ })).toBeInTheDocument();
  }, LIMIT);

  it("a failed confirm keeps the choices, focuses the first problem and does not create a booking", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(bookingInfo);
    vi.spyOn(bookingApi, "availability").mockResolvedValue(availability);
    vi.spyOn(customerApi, "profile").mockResolvedValue(profile);
    const create = vi.spyOn(bookingApi, "create");
    renderWithProviders(<BookTableView />);
    await userEvent.click(await screen.findByRole("radio", { name: /Available/ }, LOADED));
    await userEvent.click(screen.getAllByRole("button", { name: /Confirm Booking/ })[0]);
    const name = screen.getByRole("textbox", { name: /Full name/ });
    await waitFor(() => expect(name).toHaveFocus(), LOADED);
    expect(name).toHaveAccessibleDescription(/Please enter your name/);
    expect(screen.getByRole("radio", { name: /selected/ })).toHaveAttribute("aria-checked", "true"); // time kept
    expect(create).not.toHaveBeenCalled();
  }, LIMIT);

  it("a time error from the server is linked to the time options", async () => {
    vi.spyOn(bookingApi, "info").mockResolvedValue(bookingInfo);
    vi.spyOn(bookingApi, "availability").mockResolvedValue(availability);
    vi.spyOn(customerApi, "profile").mockResolvedValue(profile);
    const { ApiError } = await import("@/lib/api");
    vi.spyOn(bookingApi, "create").mockRejectedValue(new ApiError(400, "VALIDATION_FAILED", "Invalid", [{ field: "startsAt", message: "That time is no longer available" }]));
    renderWithProviders(<BookTableView />);
    await userEvent.click(await screen.findByRole("radio", { name: /Available/ }, LOADED));
    await userEvent.type(screen.getByRole("textbox", { name: /Full name/ }), "Asha Rao");
    await userEvent.click(screen.getAllByRole("button", { name: /Confirm Booking/ })[0]);
    const group = await screen.findByRole("radiogroup", { name: "Time" }, LOADED);
    await waitFor(() => expect(group).toHaveAccessibleDescription("That time is no longer available"), LOADED);
    expect(group).toHaveAttribute("aria-invalid", "true");
  }, LIMIT);
});

describe("booking confirmation", () => {
  it("shows the reference first and the customer wording for a request under review", async () => {
    const b = {
      bookingNumber: 31, status: "PENDING_APPROVAL", startsAt: "2026-11-14T13:30:00Z", partySize: 7, seatingArea: null, tableCount: 2,
      guestName: "Asha Rao", guestPhone: "+919876543210", occasion: null, specialRequest: null, declinedReason: null,
      venue: { name: "Caffino Grand", address: null, latitude: null, longitude: null },
      cancellation: { allowed: false, deadline: null, policy: null },
    } as unknown as CustomerBooking;
    vi.spyOn(bookingApi, "get").mockResolvedValue(b);
    renderWithProviders(<BookingConfirmedView bookingNumber={31} />);
    expect(await screen.findByText("Pending review", {}, LOADED)).toBeInTheDocument();
    const rows = screen.getAllByRole("term").map((t) => t.textContent);
    expect(rows[0]).toBe("Booking reference");
    expect(screen.getByText("#31")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "contact the restaurant" })).toHaveAttribute("href", "/contact");
  }, LIMIT);
});

const hallInfo: HallInfo = {
  open: true, name: "Party Hall", description: null, minGuests: 20, maxGuests: 100, packages: [],
  slots: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, opensAt: "19:00:00", closesAt: "23:00:00", closesNextDay: false })),
  minNoticeDays: null, earliestDate: "2026-11-12", advanceType: null, advanceValue: null, cancellationPolicy: null,
};

describe("Party Hall enquiry", () => {
  it("says it is an enquiry, shows the verified number, and a failed send focuses the first problem", async () => {
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: hallInfo, error: null });
    vi.spyOn(hallApi, "availability").mockResolvedValue({ date: "2026-11-20", slots: [] });
    vi.spyOn(customerApi, "profile").mockResolvedValue(profile);
    const submit = vi.spyOn(hallApi, "submit");
    renderWithProviders(<PartyHallView />);
    expect(screen.getByText(/An enquiry, not a booking/)).toBeInTheDocument();
    expect(await screen.findByText("Verified", {}, LOADED)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: /Send Enquiry/ })[0]);
    const date = screen.getByLabelText(/Event date/);
    await waitFor(() => expect(date).toHaveFocus(), LOADED);
    expect(date).toHaveAccessibleDescription(/Choose the event date/);
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Event type" })).toBeInTheDocument();
  }, LIMIT);
});

const enquiry = (over: Partial<CustomerEnquiry> = {}): CustomerEnquiry => ({
  enquiryNumber: 9, status: "QUOTED", eventType: "BIRTHDAY", eventDate: "2026-12-05", startsAt: "2026-12-05T13:30:00Z", endsAt: "2026-12-05T17:30:00Z",
  guestCount: 60, packageName: null, packagePricePerPerson: null, estimate: null, budgetPerPerson: null, contactName: "Asha Rao",
  contactPhone: "+919876543210", contactEmail: null, requirements: null,
  quotation: { quotedAmount: "60000.00", advanceRequired: "15000.00", advancePaid: "5000.00", note: null, sentAt: "2026-11-13T10:00:00Z", holdExpiresAt: null },
  lostReason: null, cancellationPolicy: null, canWithdraw: true, timeline: [],
  online: { available: true, kind: "ADVANCE", amountDue: "10000.00", processing: false, testMode: true },
  payments: [], ...over,
});

describe("Party Hall quotation", () => {
  it("separates quote, paid so far and the amount due (from the API), and says it is not confirmed yet", async () => {
    vi.spyOn(hallApi, "get").mockResolvedValue(enquiry());
    renderWithProviders(<EnquiryView enquiryNumber={9} />);
    const card = (await screen.findByRole("heading", { name: "Quotation" }, LOADED)).closest("section")!;
    const q = within(card);
    expect(q.getByText("Not confirmed yet")).toBeInTheDocument();
    expect(q.getByText("Quotation total").nextSibling).toHaveTextContent("₹60,000");
    expect(q.getByText("Advance needed to confirm").nextSibling).toHaveTextContent("₹15,000");
    expect(q.getByText("Paid so far").nextSibling).toHaveTextContent("₹5,000");
    expect(q.getByText("Advance due now").nextSibling).toHaveTextContent("₹10,000"); // the API's amountDue
  }, LIMIT);

  it("shows no 'due now' line when the API offers nothing to pay online, and 'Booking confirmed' only once confirmed", async () => {
    vi.spyOn(hallApi, "get").mockResolvedValue(enquiry({ status: "CONFIRMED", online: null,
      quotation: { quotedAmount: "60000.00", advanceRequired: "15000.00", advancePaid: "15000.00", note: null, sentAt: null, holdExpiresAt: null } }));
    renderWithProviders(<EnquiryView enquiryNumber={9} />);
    const card = (await screen.findByRole("heading", { name: "Quotation" }, LOADED)).closest("section")!;
    expect(within(card).getByText("Booking confirmed")).toBeInTheDocument();
    expect(within(card).queryByText(/due now/)).toBeNull();
  }, LIMIT);
});
