import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StaffLoginForm } from "@/components/auth/StaffLoginForm";
import { FoodImage } from "@/components/food/FoodImage";
import { ApiError } from "@/lib/api";
import { staffAuth } from "@/lib/auth";
import { Button } from "./Button";
import { Chip } from "./Choice";
import { Drawer } from "./Modal";

// Phase 9.5 Step 8: accessibility refinements (presentation only).

describe("touch targets", () => {
  it("small buttons and filter chips keep their look but get a 44px tap area", () => {
    render(<><Button size="sm">Open</Button><Chip selected={false} onClick={() => {}}>Veg only</Chip><Chip size="lg" selected onClick={() => {}}>New</Chip></>);
    const sm = screen.getByRole("button", { name: "Open" });
    expect(sm).toHaveClass("h-btn-sm", "relative", "before:-inset-y-[4.5px]"); // 35 + 2 × 4.5 = 44
    const chip = screen.getByRole("button", { name: "Veg only" });
    expect(chip).toHaveClass("h-chip", "relative", "before:-inset-y-[5.5px]"); // 33 + 2 × 5.5 = 44
    expect(screen.getByRole("button", { name: "New" })).toHaveClass("h-11");
  });
});

describe("staff sign-in form", () => {
  it("labels both fields, links each missing-field error to its field and focuses the first", async () => {
    const login = vi.spyOn(staffAuth, "login");
    render(<StaffLoginForm />);
    const email = screen.getByLabelText(/Email/);
    const password = screen.getByLabelText(/Password/);
    expect(email).toBeRequired();
    expect(password).toBeRequired();
    await userEvent.type(password, "secret");
    await userEvent.click(screen.getByRole("button", { name: /Sign in/ }));
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAccessibleDescription("Enter your email.");
    expect(password).not.toHaveAttribute("aria-invalid");
    expect(password).toHaveValue("secret"); // entered values are kept
    await waitFor(() => expect(email).toHaveFocus());
    expect(login).not.toHaveBeenCalled();
  });

  it("a rejected sign-in is announced and linked to the password field, which gets focus", async () => {
    vi.spyOn(staffAuth, "login").mockRejectedValue(new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.", []));
    render(<StaffLoginForm />);
    await userEvent.type(screen.getByLabelText(/Email/), "m@caffino.test");
    await userEvent.type(screen.getByLabelText(/Password/), "wrong");
    await userEvent.click(screen.getByRole("button", { name: /Sign in/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    const password = screen.getByLabelText(/Password/);
    expect(password).toHaveAccessibleDescription("Email or password is incorrect.");
    await waitFor(() => expect(password).toHaveFocus());
    expect(screen.getByLabelText(/Email/)).toHaveValue("m@caffino.test");
  });
});

describe("drawer body", () => {
  it("becomes a focusable, labelled region only when it scrolls and has nothing focusable", async () => {
    const tall = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(2000);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(500);
    const { rerender } = render(<Drawer open title="Hall setup" onClose={() => {}}><input aria-label="Capacity" disabled /></Drawer>);
    const region = await screen.findByRole("region", { name: "Hall setup", hidden: true });
    expect(region).toHaveAttribute("tabindex", "0");
    rerender(<Drawer open title="Hall setup" onClose={() => {}}><input aria-label="Capacity" /></Drawer>);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Hall setup", hidden: true })).toBeNull());
    tall.mockRestore();
  });
});

describe("unavailable dish placeholder", () => {
  it("keeps readable text: no fading on the placeholder, only on real photos", () => {
    const { container } = render(<FoodImage alt="Paneer Tikka" muted />);
    expect(container.firstElementChild).not.toHaveClass("opacity-50");
    expect(screen.getByRole("img", { name: "Paneer Tikka" })).toHaveClass("text-ink-soft");
  });
});
