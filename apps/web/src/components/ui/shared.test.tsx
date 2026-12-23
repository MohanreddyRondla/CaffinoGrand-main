import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Alert } from "./Alert";
import { Badge } from "./Badge";
import { Button, IconButton, buttonClasses } from "./Button";
import { Card } from "./Card";
import { Chip } from "./Choice";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dropdown } from "./Dropdown";
import { EmptyState, Tooltip } from "./Feedback";
import { FormError, InfoBanner } from "./FormError";
import { Drawer, Modal, openDialogCount } from "./Modal";
import { TOAST_DURATION_MS, ToastProvider, useToast } from "./Toast";

// Phase 9.5 Step 2: shared component states, dialogs, notifications.

describe("Button states", () => {
  it("has a pressed state and spec disabled styles (not just a fade)", () => {
    for (const variant of ["primary", "secondary", "outline", "ghost", "danger"] as const) {
      const c = buttonClasses({ variant });
      expect(c).toContain("enabled:active:translate-y-px");
      expect(c).toContain("motion-reduce:enabled:active:translate-y-0");
      expect(c).toContain("disabled:text-grey");
      expect(c).not.toContain("disabled:opacity-50");
    }
    expect(buttonClasses({ variant: "outline" })).toContain("disabled:border-line");
  });

  it("no longer carries per-variant focus classes (the global focus ring applies)", () => {
    expect(buttonClasses({ variant: "secondary" })).not.toContain("focus-visible:outline-brand-gold");
  });

  it("IconButton: label is the accessible name, sizes 44 / 36", () => {
    render(
      <>
        <IconButton label="Close panel">x</IconButton>
        <IconButton label="Edit" size="sm" variant="outline">e</IconButton>
      </>,
    );
    const close = screen.getByRole("button", { name: "Close panel" });
    expect(close).toHaveClass("size-11");
    expect(close).not.toHaveAttribute("title");
    expect(screen.getByRole("button", { name: "Edit" })).toHaveClass("size-9", "border-line");
  });
});

describe("Chip", () => {
  it("is a toggle button with hover, pressed and disabled states", () => {
    render(<Chip selected={false} onClick={() => {}} disabled count={3}>Ready</Chip>);
    const chip = screen.getByRole("button", { name: /Ready/ });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(chip).toBeDisabled();
    expect(chip.className).toContain("disabled:bg-cream");
    expect(chip.className).toContain("enabled:active:translate-y-px");
  });
});

describe("Badge", () => {
  it("uses a round 6px marker (spec) and keeps the text as the meaning", () => {
    render(<Badge tone="warning">New</Badge>);
    const badge = screen.getByText("New");
    const dot = badge.querySelector("span[aria-hidden]");
    expect(dot).toHaveClass("size-1.5", "rounded-full");
    expect(badge).toHaveClass("text-warning-ink");
  });
});

describe("Alert / FormError / InfoBanner", () => {
  it("renders each tone with ink text, and the roles callers ask for", () => {
    render(
      <>
        <Alert tone="warning" title="Orders paused">New orders are not accepted.</Alert>
        <FormError message="Something went wrong" />
        <InfoBanner>Your session has expired</InfoBanner>
      </>,
    );
    expect(screen.getByText("Orders paused")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("status")).toHaveTextContent("Your session has expired");
    expect(screen.getByRole("alert")).toHaveClass("bg-error-bg", "text-ink");
  });

  it("FormError renders nothing without a message", () => {
    const { container } = render(<FormError message={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Card / EmptyState", () => {
  it("Card uses the shared surface and padding scale", () => {
    render(<Card data-testid="c" padding="lg" raised>x</Card>);
    expect(screen.getByTestId("c")).toHaveClass("rounded-lg", "border-line", "bg-white", "p-6", "shadow-sm");
  });

  it("EmptyState heading level follows the page outline", () => {
    render(<EmptyState title="Nothing yet" headingLevel={2} />);
    expect(screen.getByRole("heading", { level: 2, name: "Nothing yet" })).toBeInTheDocument();
  });
});

describe("Dialogs", () => {
  afterEach(() => {
    document.documentElement.style.overflow = "";
  });

  function Stack() {
    const [drawer, setDrawer] = useState(false);
    const [modal, setModal] = useState(false);
    return (
      <>
        <button onClick={() => setDrawer(true)}>Open drawer</button>
        <Drawer open={drawer} onClose={() => setDrawer(false)} title="Order" description="Order details">
          <button onClick={() => setModal(true)}>Reject</button>
        </Drawer>
        <Modal open={modal} onClose={() => setModal(false)} title="Reject order?">
          <button onClick={() => setModal(false)}>Keep order</button>
        </Modal>
      </>
    );
  }

  it("keeps the page scroll-locked while a drawer is still open under a closed modal", async () => {
    const user = userEvent.setup();
    render(<Stack />);
    await user.click(screen.getByRole("button", { name: "Open drawer" }));
    expect(document.documentElement.style.overflow).toBe("hidden");
    await user.click(screen.getByRole("button", { name: "Reject" }));
    expect(openDialogCount()).toBe(2);
    await user.click(screen.getByRole("button", { name: "Keep order" }));
    expect(openDialogCount()).toBe(1);
    expect(document.documentElement.style.overflow).toBe("hidden");
    await user.click(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(openDialogCount()).toBe(0);
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("Drawer is described by its description", async () => {
    const user = userEvent.setup();
    render(<Stack />);
    await user.click(screen.getByRole("button", { name: "Open drawer" }));
    const drawer = screen.getByText("Order details").closest("dialog")!;
    expect(drawer).toHaveAttribute("aria-describedby", screen.getByText("Order details").id);
  });

  it("returns focus to the control that opened it", async () => {
    const user = userEvent.setup();
    function Opener() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Log out</button>
          <ConfirmDialog open={open} title="Log out?" confirmLabel="Log out now" onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)} />
        </>
      );
    }
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "Log out" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(opener).toHaveFocus();
  });

  it("Esc closes a dismissible dialog but not one that is busy", () => {
    const onCancel = vi.fn();
    const { rerender } = render(<ConfirmDialog open title="Delete?" confirmLabel="Delete" onConfirm={() => {}} onCancel={onCancel} />);
    const dialog = screen.getByRole("dialog", { hidden: true });
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    rerender(<ConfirmDialog open busy title="Delete?" confirmLabel="Delete" onConfirm={() => {}} onCancel={onCancel} />);
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancel", hidden: true })).toBeDisabled();
  });

  it("ConfirmDialog calls onConfirm once for a double click (before the caller sets busy)", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="Refund ₹80?" confirmLabel="Refund" onConfirm={onConfirm} onCancel={() => {}} />);
    await user.dblClick(screen.getByRole("button", { name: "Refund" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("Toasts", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function Trigger({ tone, message }: { tone: "success" | "error"; message: string }) {
    const toast = useToast();
    return <button onClick={() => toast.show(message, tone)}>Show {tone}</button>;
  }

  it("success toasts close after the duration; error toasts stay until dismissed", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger tone="success" message="Booking confirmed" />
        <Trigger tone="error" message="Could not reach the server" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show success" }));
    fireEvent.click(screen.getByRole("button", { name: "Show error" }));
    act(() => { vi.advanceTimersByTime(TOAST_DURATION_MS + 100); });
    expect(screen.queryByText("Booking confirmed")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not reach the server");
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText("Could not reach the server")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Could not reach the server")).toBeNull();
  });

  it("pauses while the pointer is over a toast", () => {
    vi.useFakeTimers();
    render(<ToastProvider><Trigger tone="success" message="Saved" /></ToastProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Show success" }));
    const toast = screen.getByRole("status");
    fireEvent.mouseEnter(toast);
    act(() => { vi.advanceTimersByTime(TOAST_DURATION_MS * 3); });
    expect(screen.getByText("Saved")).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => { vi.advanceTimersByTime(TOAST_DURATION_MS + 100); });
    expect(screen.queryByText("Saved")).toBeNull();
  });
});

describe("Tooltip", () => {
  it("describes its trigger, shows on focus and hides on Esc", async () => {
    const user = userEvent.setup();
    render(<Tooltip text="Only the owner can change this"><button>Edit hours</button></Tooltip>);
    const trigger = screen.getByRole("button", { name: "Edit hours" });
    const tip = screen.getByRole("tooltip", { hidden: true });
    expect(trigger).toHaveAttribute("aria-describedby", tip.id);
    expect(tip).toHaveClass("hidden");
    await user.tab();
    expect(tip).toHaveClass("block");
    await user.keyboard("{Escape}");
    expect(tip).toHaveClass("hidden");
    expect(trigger).toHaveFocus();
  });
});

describe("Dropdown", () => {
  it("Home and End move to the first and last item", async () => {
    const user = userEvent.setup();
    render(
      <Dropdown
        label="Account"
        trigger="Me"
        items={[
          { key: "a", label: "Profile", onSelect: () => {} },
          { key: "b", label: "Help", onSelect: () => {} },
          { key: "c", label: "Log out", onSelect: () => {} },
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByRole("menuitem", { name: "Profile" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("menuitem", { name: "Log out" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("menuitem", { name: "Profile" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Account" })).toHaveFocus();
  });
});

describe("Button loading prevents duplicate submissions", () => {
  it("ignores clicks while loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Place order</Button>);
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
