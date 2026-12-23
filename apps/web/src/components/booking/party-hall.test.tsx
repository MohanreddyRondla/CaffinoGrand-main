import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EnquiryPanel } from "@/app/admin/party-hall/EnquiryPanel";
import { PartyHallGate } from "@/app/party-hall/PartyHallGate";
import { PartyHallView } from "@/app/party-hall/PartyHallView";
import type { StaffProfile } from "@/lib/auth";
import * as hall from "@/lib/party-hall";
import { estimateFor, hallApi, staffHallApi, suggestedAdvance, waLink, type HallInfo, type StaffEnquiry } from "@/lib/party-hall";
import { renderWithProviders } from "@/test/render";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => "/party-hall" }));
vi.mock("@/hooks/useSiteData", () => ({
  useCustomerSession: () => ({ status: "signed-out", name: null }),
  useRestaurant: () => null,
}));

const info = (over: Partial<HallInfo> = {}): HallInfo => ({
  open: true, name: "Party Hall", description: null, minGuests: 20, maxGuests: 100,
  packages: [{ id: "p1", name: "Silver", description: null, inclusions: ["Buffet"], pricePerPerson: "500.50", minGuests: 30, active: true, sortOrder: 1 }],
  slots: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, opensAt: "19:00:00", closesAt: "23:00:00", closesNextDay: false })),
  minNoticeDays: null, earliestDate: "2026-11-12", advanceType: "PERCENT", advanceValue: "25.00", cancellationPolicy: null, ...over,
});

beforeEach(() => {
  vi.restoreAllMocks();
  push.mockReset();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/party-hall");
});

describe("party hall helpers", () => {
  it("estimates package price × guests in exact paise", () => {
    expect(estimateFor({ pricePerPerson: "500.50" }, 3)).toBe("1501.50");
    expect(estimateFor({ pricePerPerson: null }, 3)).toBeNull();
    expect(estimateFor(null, 3)).toBeNull();
    expect(estimateFor({ pricePerPerson: "500" }, Number.NaN)).toBeNull();
  });

  it("suggests the advance from the configured rule, capped at the total", () => {
    expect(suggestedAdvance("PERCENT:25.00", "40000.50")).toBe("10000.13");
    expect(suggestedAdvance("FIXED:5000.00", "40000")).toBe("5000.00");
    expect(suggestedAdvance("FIXED:5000.00", "3000")).toBe("3000.00");
    expect(suggestedAdvance(null, "40000")).toBeNull();
    expect(suggestedAdvance("PERCENT:25.00", "abc")).toBeNull();
  });

  it("builds a click-to-chat link without sending anything", () => {
    expect(waLink("+919876543210", "Hi & bye")).toBe("https://wa.me/919876543210?text=Hi%20%26%20bye");
  });
});

describe("Party Hall page", () => {
  it("keeps the existing 'opens soon' page while enquiries are not open", async () => {
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info({ open: false }), error: null });
    renderWithProviders(<PartyHallGate closed={<p>Party hall enquiries open soon</p>} open={<p>Enquiry form</p>} />);
    expect(screen.getByText("Party hall enquiries open soon")).toBeInTheDocument();
    expect(screen.queryByText("Enquiry form")).toBeNull();
  });

  it("shows a labelled estimate only for a priced package and promises no response time", async () => {
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info(), error: null });
    vi.spyOn(hallApi, "availability").mockResolvedValue({ date: "2026-11-20", slots: [] });
    renderWithProviders(<PartyHallView />);
    await userEvent.type(screen.getByLabelText(/Expected guests/), "40");
    expect(screen.queryByText(/Not a quotation/)).toBeNull();
    // The button is now labelled "Select Package" (and names the package for screen readers).
    await userEvent.click(screen.getByRole("radio", { name: "Select Package: Silver" }));
    expect(await screen.findByText(/Not a quotation/)).toBeInTheDocument();
    expect(screen.getAllByText("₹20,020").length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain("Our team will contact you");
    expect(document.body.textContent).not.toMatch(/within \d|hours? to respond|SMS sent|WhatsApp sent/i);
    expect(document.body.textContent).toContain("25% of the quoted total");
  });

  it("carries the date and guests over from Book a Table and keeps the form across login", async () => {
    window.history.replaceState(null, "", "/party-hall?date=2026-11-20&guests=45");
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info(), error: null });
    vi.spyOn(hallApi, "availability").mockResolvedValue({ date: "2026-11-20", slots: [{ startsAt: "2026-11-20T13:30:00Z", endsAt: "2026-11-20T17:30:00Z", available: true }] });
    const submit = vi.spyOn(hallApi, "submit");
    renderWithProviders(<PartyHallView />);
    await waitFor(() => expect(screen.getByLabelText(/Expected guests/)).toHaveValue(45));
    expect(screen.getByLabelText(/Event date/)).toHaveValue("2026-11-20");
    await userEvent.selectOptions(await screen.findByLabelText(/Time slot/), "2026-11-20T13:30:00Z");
    await userEvent.type(screen.getByLabelText(/Full name/), "Asha Rao");
    await userEvent.click(screen.getAllByRole("button", { name: /Send Enquiry/ })[0]);
    expect(push).toHaveBeenCalledWith("/login?next=%2Fparty-hall");
    expect(submit).not.toHaveBeenCalled();
    expect(JSON.parse(sessionStorage.getItem("cg-hall-draft")!)).toMatchObject({ date: "2026-11-20", guests: "45", name: "Asha Rao", slot: "2026-11-20T13:30:00Z" });
  });
});

describe("Party Hall page: capacity, packages, slots and the enquiry bar", () => {
  const slot = { startsAt: "2026-11-20T13:30:00Z", endsAt: "2026-11-20T17:30:00Z", available: true };

  it("shows the configured capacity everywhere and never a hard-coded example number", () => {
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info({ minGuests: null, maxGuests: 15, packages: [] }), error: null });
    renderWithProviders(<PartyHallView />);
    expect(screen.getByText("Up to 15 guests")).toBeInTheDocument();
    const guests = screen.getByLabelText(/Expected guests/);
    expect(guests).toHaveAccessibleDescription("Capacity: Up to 15 guests");
    expect(guests).toHaveAttribute("max", "15");
    expect(guests).toHaveAttribute("placeholder", "Number of guests");
    expect(document.body.textContent).not.toMatch(/e\.g\. 60/);
  });

  it("rejects a guest count above the hall capacity with the API's wording, before anything is sent", async () => {
    window.history.replaceState(null, "", "/party-hall?date=2026-11-20");
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info({ minGuests: null, maxGuests: 15, packages: [] }), error: null });
    vi.spyOn(hallApi, "availability").mockResolvedValue({ date: "2026-11-20", slots: [slot] });
    const submit = vi.spyOn(hallApi, "submit");
    renderWithProviders(<PartyHallView />);
    const guests = screen.getByLabelText(/Expected guests/);
    await userEvent.type(guests, "60");
    expect(guests).toHaveAccessibleDescription(/The hall holds up to 15 guests\./);
    expect(guests).toBeInvalid();
    await userEvent.selectOptions(await screen.findByLabelText(/Time slot/), slot.startsAt);
    await userEvent.type(screen.getByLabelText(/Full name/), "Asha Rao");
    await userEvent.click(screen.getAllByRole("button", { name: /Send Enquiry/ })[0]);
    await waitFor(() => expect(guests).toHaveFocus());
    expect(push).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    await userEvent.clear(guests);
    await userEvent.type(guests, "15");
    expect(guests).toHaveAccessibleDescription("Capacity: Up to 15 guests");
    expect(guests).toBeValid();
  });

  it("applies the hall minimum and the selected package's minimum", async () => {
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info(), error: null }); // hall 20–100, Silver from 30
    vi.spyOn(hallApi, "availability").mockResolvedValue({ date: "2026-11-20", slots: [] });
    renderWithProviders(<PartyHallView />);
    const guests = screen.getByLabelText(/Expected guests/);
    await userEvent.type(guests, "10");
    expect(guests).toHaveAccessibleDescription(/The hall is for at least 20 guests\./);
    await userEvent.clear(guests);
    await userEvent.type(guests, "25");
    expect(guests).toBeValid();
    await userEvent.click(screen.getByRole("radio", { name: "Select Package: Silver" }));
    expect(guests).toHaveAccessibleDescription(/Silver is for at least 30 guests\./);
  });

  it("a package can be selected and removed again, and the selection is stated in text", async () => {
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info(), error: null });
    renderWithProviders(<PartyHallView />);
    const group = screen.getByRole("radiogroup", { name: "Package" });
    expect(group).toHaveTextContent("₹500.50");
    expect(group).toHaveTextContent("Buffet");
    await userEvent.click(screen.getByRole("radio", { name: "Select Package: Silver" }));
    const chosen = screen.getByRole("radio", { name: /Silver selected/ });
    expect(chosen).toHaveAttribute("aria-checked", "true");
    expect(chosen).toHaveTextContent("Selected");
    await userEvent.click(chosen);
    expect(screen.getByRole("radio", { name: "Select Package: Silver" })).toHaveAttribute("aria-checked", "false");
  });

  it("offers every event type and no package section when none is configured", async () => {
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info({ packages: [] }), error: null });
    renderWithProviders(<PartyHallView />);
    const types = screen.getByRole("group", { name: "Event type" });
    for (const label of ["Birthday", "Anniversary", "Corporate", "Family function", "Other"]) {
      expect(types.querySelector(`button[aria-pressed]`)).not.toBeNull();
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    await userEvent.click(screen.getByRole("button", { name: "Corporate" }));
    expect(screen.getByRole("button", { name: "Corporate" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Birthday" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("radiogroup", { name: "Package" })).toBeNull();
  });

  it("a date with no free slot says so and never lists invented times", async () => {
    window.history.replaceState(null, "", "/party-hall?date=2026-11-20");
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info(), error: null });
    vi.spyOn(hallApi, "availability").mockResolvedValue({ date: "2026-11-20", slots: [] });
    renderWithProviders(<PartyHallView />);
    const select = screen.getByLabelText(/Time slot/);
    await waitFor(() => expect(select).toHaveAccessibleDescription("No time slots are free on this date. Please choose another date."));
    expect(select.querySelectorAll("option")).toHaveLength(1); // only the "No slots on this day" placeholder
  });

  it("the enquiry bar is sticky (part of the page), names what is missing and keeps the notice visible", async () => {
    window.history.replaceState(null, "", "/party-hall?date=2026-11-20&guests=45");
    vi.spyOn(hall, "useHallInfo").mockReturnValue({ info: info(), error: null });
    vi.spyOn(hallApi, "availability").mockResolvedValue({ date: "2026-11-20", slots: [slot] });
    renderWithProviders(<PartyHallView />);
    const bar = document.querySelector<HTMLElement>("[data-sticky-actions]")!;
    expect(bar).toHaveClass("sticky");
    expect(bar).not.toHaveClass("fixed");
    await waitFor(() => expect(bar).toHaveTextContent("Choose a time slot"));
    await userEvent.selectOptions(await screen.findByLabelText(/Time slot/), slot.startsAt);
    expect(bar).toHaveTextContent("Add your name");
    await userEvent.type(screen.getByLabelText(/Full name/), "Asha Rao");
    expect(bar).toHaveTextContent("Ready to send");
    expect(screen.getAllByText("This is an enquiry, not a confirmed booking.").length).toBeGreaterThan(0);
  });
});

describe("admin enquiry panel", () => {
  const staff = { id: "u", email: "m@caffino.test", fullName: "M", roles: ["MANAGER"], permissions: ["party_hall.view", "party_hall.manage", "party_hall.record_payment"] } as unknown as StaffProfile;
  const enquiry = (over: Partial<StaffEnquiry> = {}): StaffEnquiry => ({
    enquiryNumber: 9, status: "APPROVED", stage: "QUOTED", source: "ONLINE", eventType: "BIRTHDAY", eventDate: "2026-11-20",
    startsAt: "2026-11-20T13:30:00Z", endsAt: "2026-11-20T17:30:00Z", guestCount: 40, packageName: null, packagePricePerPerson: null,
    estimate: null, budgetPerPerson: null, contactName: "Asha Rao", contactPhone: "+919876543210", contactEmail: null, requirements: null,
    internalNote: null, quotation: { quotedAmount: "40000.00", advanceRequired: "10000.00", advancePaid: "4000.00", note: null, sentAt: null, holdExpiresAt: "2026-11-14T10:00:00Z" },
    suggestedAdvanceRule: "PERCENT:25.00", holdHours: 48, lostReason: null, cancellationReason: null, createdAt: "2026-11-12T10:00:00Z",
    payments: [], conflicts: [], timeline: [], allowedActions: ["NOTE", "QUOTE", "RELEASE_HOLD", "LOST", "RECORD_PAYMENT"], onlineInProgress: null, ...over,
  });

  it("keeps confirmation disabled until the full advance is received", async () => {
    vi.spyOn(staffHallApi, "get").mockResolvedValue(enquiry());
    const confirm = vi.spyOn(staffHallApi, "confirm");
    renderWithProviders(<EnquiryPanel staff={staff} enquiryNumber={9} onChanged={() => undefined} onClose={() => undefined} />);
    const button = await screen.findByRole("button", { name: /Mark as confirmed/ });
    expect(button).toBeDisabled();
    expect(screen.getByText(/₹6,000 still due/)).toBeInTheDocument();
    expect(screen.getByText(/released automatically/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /WhatsApp/ }).getAttribute("href")).toContain("wa.me/919876543210");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("disables Void when it would leave a confirmed booking below its advance", async () => {
    const pay = (id: string, amount: string, kind: "ADVANCE" | "BALANCE" = "ADVANCE") => ({ id, kind, method: "CASH", status: "RECEIVED", amount, reference: null,
      receivedAt: "2026-11-12T10:00:00Z", recordedBy: "M", note: null, voidedAt: null, voidReason: null, refundedAmount: "0.00", onlinePaymentId: null });
    vi.spyOn(staffHallApi, "get").mockResolvedValue(enquiry({
      status: "CONFIRMED", stage: "CONFIRMED", allowedActions: ["NOTE", "CANCEL", "RECORD_PAYMENT"],
      quotation: { quotedAmount: "40000.00", advanceRequired: "10000.00", advancePaid: "10000.00", note: null, sentAt: null, holdExpiresAt: null },
      payments: [pay("a", "4000.00"), pay("b", "6000.00")],
    }));
    const { unmount } = renderWithProviders(<EnquiryPanel staff={staff} enquiryNumber={9} onChanged={() => undefined} onClose={() => undefined} />);
    const voids = await screen.findAllByRole("button", { name: "Void" });
    expect(voids).toHaveLength(2);
    voids.forEach((b) => expect(b).toBeDisabled());
    expect(screen.getAllByText("Needed for the confirmed advance")).toHaveLength(2);
    unmount();

    // With a balance payment on top, any single payment can be voided without underpaying.
    vi.spyOn(staffHallApi, "get").mockResolvedValue(enquiry({
      status: "CONFIRMED", stage: "CONFIRMED", allowedActions: ["NOTE", "CANCEL", "RECORD_PAYMENT"],
      quotation: { quotedAmount: "40000.00", advanceRequired: "10000.00", advancePaid: "16000.00", note: null, sentAt: null, holdExpiresAt: null },
      payments: [pay("a", "4000.00"), pay("b", "6000.00"), pay("c", "6000.00", "BALANCE")],
    }));
    renderWithProviders(<EnquiryPanel staff={staff} enquiryNumber={9} onChanged={() => undefined} onClose={() => undefined} />);
    const enabled = await screen.findAllByRole("button", { name: "Void" });
    expect(enabled.filter((b) => !(b as HTMLButtonElement).disabled)).toHaveLength(3);
  });

  it("warns staff before recording a payment while the customer is paying online", async () => {
    vi.spyOn(staffHallApi, "get").mockResolvedValue(enquiry({
      onlineInProgress: { kind: "ADVANCE", amount: "6000.00", status: "CREATED", startedAt: "2026-11-12T10:00:00Z", checkoutClosesAt: "2026-11-12T10:10:00Z" },
    }));
    renderWithProviders(<EnquiryPanel staff={staff} enquiryNumber={9} onChanged={() => undefined} onClose={() => undefined} />);
    expect((await screen.findAllByTestId("online-in-progress"))[0]).toHaveTextContent(/opened online payment for ₹6,000.*closes their payment screen/);
    await userEvent.click(screen.getByRole("button", { name: "Record payment" }));
    expect(screen.getAllByTestId("online-in-progress").length).toBeGreaterThanOrEqual(2);
    expect(document.body.textContent).not.toContain("Online payments are not available yet");
  });

  it("offers confirmation when the API allows it", async () => {
    vi.spyOn(staffHallApi, "get").mockResolvedValue(enquiry({
      quotation: { quotedAmount: "40000.00", advanceRequired: "10000.00", advancePaid: "10000.00", note: null, sentAt: null, holdExpiresAt: null },
      status: "QUOTED", allowedActions: ["NOTE", "QUOTE", "HOLD", "CONFIRM", "LOST", "RECORD_PAYMENT"],
    }));
    const confirm = vi.spyOn(staffHallApi, "confirm").mockResolvedValue(enquiry({ status: "CONFIRMED", stage: "CONFIRMED", allowedActions: ["NOTE", "CANCEL"] }));
    renderWithProviders(<EnquiryPanel staff={staff} enquiryNumber={9} onChanged={() => undefined} onClose={() => undefined} />);
    expect(await screen.findByRole("button", { name: /hold date \(48 h\)/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Mark as confirmed/ }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(9));
  });
});
