import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DatePicker } from "./DatePicker";
import { GuestSelector } from "./GuestSelector";
import { TimeSlotPicker, type TimeSlot } from "./TimeSlotPicker";

const slots: TimeSlot[] = [
  { value: "a", label: "7:00 PM", status: "AVAILABLE" },
  { value: "b", label: "7:30 PM", status: "NEEDS_APPROVAL" },
  { value: "c", label: "8:00 PM", status: "BOOKED" },
  { value: "d", label: "8:30 PM", status: "FULL" },
];

describe("TimeSlotPicker", () => {
  it("lets people choose available and approval slots, but not booked or full ones", async () => {
    const onChange = vi.fn();
    render(<TimeSlotPicker slots={slots} value="a" onChange={onChange} />);
    expect(screen.getByRole("radio", { name: "7:00 PM, selected" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "8:00 PM, Booked" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "8:30 PM, Full" })).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "7:30 PM, Needs approval" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });
});

describe("DatePicker", () => {
  it("labels Today/Tomorrow, skips disabled dates with the arrow keys", async () => {
    const onChange = vi.fn();
    const dates = [{ value: "2030-01-10" }, { value: "2030-01-11", disabled: true, disabledReason: "Closed" }, { value: "2030-01-12" }];
    render(<DatePicker dates={dates} value="2030-01-10" onChange={onChange} today="2030-01-10" />);
    const todayPill = screen.getByRole("radio", { name: /Thursday.*10 January 2030/ });
    expect(todayPill).toHaveTextContent("Today");
    expect(screen.getByRole("radio", { name: /Closed/ })).toBeDisabled();
    todayPill.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledWith("2030-01-12");
  });
});

describe("GuestSelector", () => {
  it("caps guests at the configured maximum and shows the hint", () => {
    render(<GuestSelector value={10} onChange={() => {}} max={10} hint="For groups above 10, use Party Hall." />);
    expect(screen.getByRole("button", { name: "Increase guests" })).toBeDisabled();
    expect(screen.getByText("For groups above 10, use Party Hall.")).toBeInTheDocument();
  });
});
