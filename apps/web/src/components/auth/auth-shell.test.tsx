import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuthShell } from "./AuthShell";

// Staff sign-in branding: one prominent logo (the top logo bar is gone) with the description under it
// and no visible brand headline, with the card floating on the right. Motion is opt-in through
// motion-safe (the global reduced-motion rule also stops it).

const INTRO = "Orders, bookings, party hall enquiries and the menu, in one place.";

function renderStaff() {
  return render(
    <AuthShell audience="staff" intro={INTRO} mobileIntro="Staff sign in.">
      <p>staff form</p>
    </AuthShell>,
  );
}

describe("staff sign-in panel", () => {
  it("shows the horizontal logo once, large and centred, with the description and no visible headline", () => {
    renderStaff();
    const logos = screen.getAllByRole("img", { name: "Caffino Grand" });
    expect(logos).toHaveLength(1);
    expect(logos[0]).toHaveAttribute("src", expect.stringContaining("logo-horizontal.png"));
    expect(logos[0]).toHaveClass("h-auto", "w-[190px]", "sm:w-[240px]", "lg:w-[360px]");
    expect(screen.queryByText(/Caffino Grand Admin/)).not.toBeInTheDocument();
    // The only heading is for assistive tech: the logo already says the brand on screen.
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("sr-only");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Caffino Grand staff sign in");
  });

  it("keeps the description readable, centred and narrow enough to wrap into two lines", () => {
    renderStaff();
    const intro = screen.getByText(INTRO);
    expect(intro).toHaveClass("mx-auto", "max-w-[38ch]", "text-body", "text-white/80", "lg:text-body-lg");
    // Sits close under the logo (no empty gap where the heading used to be).
    expect(intro).toHaveClass("mt-7", "sm:mt-8");
  });

  it("settles the logo, fades the description in, and lifts the floating card in (motion-safe only)", () => {
    renderStaff();
    expect(screen.getAllByRole("img", { name: "Caffino Grand" })[0]).toHaveClass("motion-safe:animate-brand-in");
    expect(screen.getByText(INTRO)).toHaveClass("motion-safe:animate-rise-in");
    const card = screen.getByText("staff form").parentElement;
    expect(card).toHaveClass("rounded-[20px]", "border", "border-line", "bg-white", "motion-safe:animate-rise-in");
    // Compact card (440px, 36–40px padding) with the layered shadow that deepens smoothly on hover.
    expect(card).toHaveClass("max-w-[440px]", "sm:p-9", "lg:p-10", "shadow-auth-card", "transition-shadow", "hover:shadow-auth-card-hover");
  });

  it("keeps the customer headline layout untouched", () => {
    render(
      <AuthShell headline={["Order ahead.", "Skip the wait."]} intro={INTRO} mobileIntro="Staff sign in.">
        <p>customer form</p>
      </AuthShell>,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Order ahead.Skip the wait.");
    expect(heading.children).toHaveLength(2);
    expect(screen.getByText("customer form").parentElement).not.toHaveClass("motion-safe:animate-rise-in");
  });
});
