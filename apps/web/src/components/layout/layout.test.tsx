import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { CustomerFooter } from "./CustomerFooter";
import { CustomerHeader } from "./CustomerHeader";
import { WhatsAppButton } from "./WhatsAppButton";

const setPath = (p: string) => ((globalThis as { __pathname?: string }).__pathname = p);

afterEach(() => setPath("/"));

describe("CustomerHeader (navigation)", () => {
  it("lists the six approved links and marks the current page", () => {
    setPath("/menu");
    render(<CustomerHeader cartCount={2} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link").map((l) => l.textContent);
    expect(links).toEqual(["Home", "Menu", "Book a Table", "Party Hall", "About", "Contact"]);
    expect(within(nav).getByRole("link", { name: "Menu" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Cart, 2 items" })).toHaveAttribute("href", "/cart");
    expect(screen.getByRole("link", { name: "Login" })).toHaveAttribute("href", "/login?next=%2Fmenu");
  });

  it("shows the account link when signed in", () => {
    render(<CustomerHeader account={{ signedIn: true, name: "Asha" }} />);
    expect(screen.getByRole("link", { name: "Asha, my account" })).toHaveAttribute("href", "/account");
  });
});

describe("Mobile navigation drawer", () => {
  it("opens from the menu button with all links and the two actions, and closes", async () => {
    setPath("/");
    render(<CustomerHeader />);
    const toggle = screen.getByRole("button", { name: "Open menu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    const mobileNav = within(drawer).getByRole("navigation", { name: "Mobile" });
    expect(within(mobileNav).getAllByRole("link").map((l) => l.textContent)).toEqual(
      expect.arrayContaining(["Home", "Menu", "Book a Table", "Party Hall", "About", "Contact", "Login with OTP", "Order Food"]),
    );
    await userEvent.click(within(drawer).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
  });
});

describe("Footer and WhatsApp", () => {
  it("footer shows the approved link groups and no invented contact details", () => {
    render(<CustomerFooter />);
    for (const group of ["Quick Links", "Company", "Policies"]) {
      expect(screen.getByRole("navigation", { name: group })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Refund & Cancellation" })).toHaveAttribute("href", "/refund-policy");
    expect(screen.queryByText(/\+91/)).toBeNull();
  });

  it("WhatsApp button is hidden until a number is configured", () => {
    const { container, rerender } = render(<WhatsAppButton phoneE164={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<WhatsAppButton phoneE164="+919876543210" />);
    expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", "https://wa.me/919876543210");
  });
});
