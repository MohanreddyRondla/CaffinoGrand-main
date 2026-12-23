import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { staffAuth } from "@/lib/auth";
import { StaffLoginForm } from "./StaffLoginForm";

// Staff sign-in card: password reveal, field validation, sending state (one request only) and the
// redirect after a real success. Every API call is mocked; sign-in itself is unchanged.

const { router } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams((globalThis as { __search?: string }).__search ?? ""),
}));

const PROFILE = {} as StaffProfile;
const EMAIL = "manager@caffino.test";
const PASSWORD = "secret123";

function setSearch(search: string) {
  (globalThis as { __search?: string }).__search = search;
}

async function fill(email = EMAIL, password = PASSWORD) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/^Email/), email);
  await user.type(screen.getByLabelText(/^Password/), password);
  return user;
}

beforeEach(() => {
  setSearch("");
  router.replace.mockClear();
  router.refresh.mockClear();
});

describe("staff sign-in card", () => {
  it("greets the admin with one uniform charcoal heading (no accent on 'Admin')", () => {
    render(<StaffLoginForm />);
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent("Welcome Back, Admin");
    // One text run: same size, weight, family and colour for every word.
    expect(heading.children).toHaveLength(0);
    expect(heading).toHaveClass("font-display", "font-bold", "text-ink");
    expect(heading.className).not.toMatch(/gold/);
  });

  it("reveals and hides the password without changing the value", async () => {
    render(<StaffLoginForm />);
    const user = await fill();
    const password = screen.getByLabelText(/^Password/) as HTMLInputElement;

    expect(password).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveValue(PASSWORD);
    // The same field, so focus and the caret are not lost.
    expect(screen.getByLabelText(/^Password/)).toBe(password);

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveValue(PASSWORD);
  });

  it("toggles the password from the keyboard", async () => {
    render(<StaffLoginForm />);
    const user = userEvent.setup();
    screen.getByRole("button", { name: "Show password" }).focus();
    await user.keyboard("{Enter}");
    const hide = screen.getByRole("button", { name: "Hide password" });
    expect(hide).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute("type", "text");
  });

  it("asks for both fields before calling the API", async () => {
    const login = vi.spyOn(staffAuth, "login");
    render(<StaffLoginForm />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Sign in to Dashboard" }));

    expect(await screen.findByText("Enter your email.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("announces incorrect credentials, clears the password and stays on the page", async () => {
    vi.spyOn(staffAuth, "login").mockRejectedValue(
      new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect."),
    );
    render(<StaffLoginForm />);
    const user = await fill();
    await user.click(screen.getByRole("button", { name: "Sign in to Dashboard" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.getByLabelText(/^Password/)).toHaveValue("");
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Sign in to Dashboard" })).not.toBeDisabled();
  });

  it("shows the loading state and sends only one request while signing in", async () => {
    let finish!: (profile: StaffProfile) => void;
    const login = vi.spyOn(staffAuth, "login").mockReturnValue(
      new Promise<StaffProfile>((resolve) => {
        finish = resolve;
      }),
    );
    render(<StaffLoginForm />);
    const user = await fill();
    const button = screen.getByRole("button", { name: "Sign in to Dashboard" });

    await user.click(button);
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    await user.click(button);
    expect(login).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();

    finish(PROFILE);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/admin"));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("returns to the requested admin page after a real success", async () => {
    setSearch("?next=%2Fadmin%2Forders");
    vi.spyOn(staffAuth, "login").mockResolvedValue(PROFILE);
    render(<StaffLoginForm />);
    const user = await fill();
    await user.click(screen.getByRole("button", { name: "Sign in to Dashboard" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/admin/orders"));
    expect(screen.getByLabelText(/^Password/)).toHaveValue("");
  });
});
