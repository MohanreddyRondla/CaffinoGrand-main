import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Badge } from "./Badge";
import { Button, ButtonLink, buttonClasses } from "./Button";
import { Chip, Toggle } from "./Choice";
import { ConfirmDialog } from "./ConfirmDialog";
import { Input, Textarea } from "./Field";
import { Modal } from "./Modal";
import { Pagination, pageWindow } from "./Pagination";
import { StatusBadge } from "./StatusBadge";

describe("Button", () => {
  it("renders each designed variant with its colours", () => {
    expect(buttonClasses({ variant: "primary" })).toContain("bg-brand-gold");
    expect(buttonClasses({ variant: "primary" })).toContain("text-ink"); // never white on gold
    expect(buttonClasses({ variant: "secondary" })).toContain("bg-brand-green");
    expect(buttonClasses({ variant: "outline" })).toContain("border-brand-green");
    expect(buttonClasses({ variant: "outline-light" })).toContain("border-brand-gold");
    expect(buttonClasses({ variant: "ghost" })).toContain("bg-transparent");
    expect(buttonClasses({ variant: "danger" })).toContain("bg-error");
    expect(buttonClasses({ size: "md" })).toContain("h-12");
    expect(buttonClasses({ size: "sm" })).toContain("h-btn-sm");
  });

  it("is disabled and busy while loading, and does not fire clicks", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("fires clicks when enabled and defaults to type=button", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Order Food</Button>);
    const btn = screen.getByRole("button", { name: "Order Food" });
    expect(btn).toHaveAttribute("type", "button");
    await userEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("ButtonLink renders a link, not a button", () => {
    render(<ButtonLink href="/menu" arrow>Order Food</ButtonLink>);
    expect(screen.getByRole("link", { name: "Order Food" })).toHaveAttribute("href", "/menu");
  });
});

describe("Input and Textarea", () => {
  it("associates label, hint and required marker", () => {
    render(<Input label="Full name" hint="As it should appear on the booking" required />);
    const input = screen.getByLabelText(/Full name/);
    expect(input).toBeRequired();
    expect(input).toHaveAccessibleDescription("As it should appear on the booking");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("shows the validation message and marks the field invalid", () => {
    render(<Input label="Vehicle number" error="Enter the vehicle number." />);
    const input = screen.getByLabelText("Vehicle number");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Enter the vehicle number.");
  });

  it("supports disabled and prefix", () => {
    render(<Input label="Mobile number" prefix="+91" disabled />);
    expect(screen.getByLabelText("Mobile number")).toBeDisabled();
    expect(screen.getByText("+91")).toBeInTheDocument();
  });

  it("Textarea counts characters against maxLength", async () => {
    function Harness() {
      const [v, setV] = useState("");
      return <Textarea label="Note" maxLength={200} value={v} onChange={(e) => setV(e.target.value)} />;
    }
    render(<Harness />);
    await userEvent.type(screen.getByLabelText("Note"), "no onion");
    expect(screen.getByText("8/200")).toBeInTheDocument();
  });
});

describe("Modal and ConfirmDialog", () => {
  it("opens as a labelled dialog and closes with the close button", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<Modal open={false} onClose={onClose} title="Booking policy" description="How long the table is held." />);
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<Modal open onClose={onClose} title="Booking policy" description="How long the table is held." />);
    const dialog = screen.getByRole("dialog", { name: "Booking policy" });
    expect(dialog).toHaveAccessibleDescription("How long the table is held.");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on Escape (cancel) unless it is busy", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Modal open onClose={onClose} title="T" />);
    screen.getByRole("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledOnce();
    rerender(<Modal open onClose={onClose} title="T" dismissible={false} />);
    screen.getByRole("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("ConfirmDialog confirms and cancels", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="Reject this order?" confirmLabel="Reject order" tone="danger" onConfirm={onConfirm} onCancel={onCancel} />);
    await userEvent.click(screen.getByRole("button", { name: "Reject order" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe("Choices, badges and pagination", () => {
  it("Toggle is a switch reflecting its state", async () => {
    const onChange = vi.fn();
    render(<Toggle label="Accepting orders" checked onChange={onChange} />);
    const sw = screen.getByRole("switch", { name: "Accepting orders" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    await userEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("Chip exposes pressed state", () => {
    render(<Chip selected onClick={() => {}} count={4}>All</Chip>);
    expect(screen.getByRole("button", { name: /All/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("status text is always present (not colour alone)", () => {
    render(<><Badge tone="success">Confirmed</Badge><StatusBadge kind="order" status="PLACED" /><StatusBadge kind="tableBooking" status="PENDING_APPROVAL" /></>);
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.getByText("Approval")).toBeInTheDocument();
  });

  it("pagination window and navigation", async () => {
    expect(pageWindow(5, 20)).toEqual([1, "…", 4, 5, 6, "…", 20]);
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
    const onPage = vi.fn();
    render(<Pagination page={1} totalPages={3} onPageChange={onPage} totalItems={14} pageSize={5} />);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Showing 1–5 of 14")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPage).toHaveBeenCalledWith(2);
  });
});
