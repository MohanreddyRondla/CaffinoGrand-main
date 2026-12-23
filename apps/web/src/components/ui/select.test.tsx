import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Select } from "./Field";

// The shared dropdown: a real <select> (the accessible form control) with the site's own trigger and
// option list drawn over it. These tests cover both halves.
const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Bravo" },
  { value: "c", label: "Charlie", disabled: true },
  { value: "d", label: "Delta" },
];
const trigger = () => document.querySelector<HTMLElement>("[data-select-trigger]")!;
const list = () => document.querySelector<HTMLElement>("[data-select-list]");
const item = (label: string) => within(list()!).getByText(label).closest("li")!;
const openList = () => fireEvent.mouseDown(trigger());

function Controlled({ onValue, ...props }: { onValue?: (v: string) => void } & Partial<Parameters<typeof Select>[0]>) {
  const [value, setValue] = useState("a");
  return <Select label="Letter" options={OPTIONS} value={value} onChange={(e) => { setValue(e.target.value); onValue?.(e.target.value); }} {...props} />;
}

describe("Select (shared dropdown)", () => {
  it("is still a labelled select for forms, tests and assistive technology; the styled parts are presentation", () => {
    render(<Controlled name="letter" required hint="Pick one" />);
    const select = screen.getByRole("combobox", { name: /Letter/ });
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveValue("a");
    expect(select).toBeRequired();
    expect(select).toHaveAttribute("name", "letter");
    expect(select).toHaveAccessibleDescription("Pick one");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
    expect(trigger()).toHaveAttribute("aria-hidden", "true");
    expect(trigger()).toHaveTextContent("Alpha");
    expect(list()).toBeNull(); // closed until asked for
  });

  it("opens from the trigger, marks the selected option, and choosing one fires the normal onChange", async () => {
    const onValue = vi.fn();
    render(<Controlled onValue={onValue} />);
    openList();
    expect(trigger()).toHaveAttribute("data-open", "true");
    expect(screen.getByRole("combobox")).toHaveFocus(); // the keyboard keeps working after a click
    expect(item("Alpha")).toHaveAttribute("data-selected", "true");
    expect(item("Alpha").querySelector("svg")).not.toBeNull(); // tick on the selected option
    expect(item("Bravo")).toHaveAttribute("data-selected", "false");
    await userEvent.click(item("Delta"));
    expect(onValue).toHaveBeenCalledWith("d");
    expect(screen.getByRole("combobox")).toHaveValue("d");
    expect(trigger()).toHaveTextContent("Delta");
    expect(list()).toBeNull();
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("a disabled option cannot be chosen", async () => {
    const onValue = vi.fn();
    render(<Controlled onValue={onValue} />);
    openList();
    await userEvent.click(item("Charlie"));
    expect(onValue).not.toHaveBeenCalled();
    expect(list()).not.toBeNull();
  });

  it("closes on Escape, on a click outside and when focus leaves, without changing the value", async () => {
    const onValue = vi.fn();
    render(<><Controlled onValue={onValue} /><button type="button">Elsewhere</button></>);
    openList();
    await userEvent.keyboard("{Escape}");
    expect(list()).toBeNull();
    expect(screen.getByRole("combobox")).toHaveFocus();
    openList();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Elsewhere" }));
    expect(list()).toBeNull();
    openList();
    await userEvent.tab();
    expect(list()).toBeNull();
    expect(onValue).not.toHaveBeenCalled();
  });

  it("keyboard: Enter and Space open and close; arrows, Home and End change the value and skip disabled options", async () => {
    const onValue = vi.fn();
    render(<Controlled onValue={onValue} />);
    const select = screen.getByRole("combobox");
    select.focus();
    await userEvent.keyboard("{Enter}");
    expect(list()).not.toBeNull();
    await userEvent.keyboard("{ArrowDown}");
    expect(select).toHaveValue("b");
    expect(item("Bravo")).toHaveAttribute("data-selected", "true");
    await userEvent.keyboard("{ArrowDown}"); // Charlie is disabled
    expect(select).toHaveValue("d");
    await userEvent.keyboard("{ArrowDown}"); // already last
    expect(select).toHaveValue("d");
    await userEvent.keyboard("{Home}");
    expect(select).toHaveValue("a");
    await userEvent.keyboard("{End}");
    expect(select).toHaveValue("d");
    await userEvent.keyboard("{ArrowUp}");
    expect(select).toHaveValue("b");
    await userEvent.keyboard(" ");
    expect(list()).toBeNull();
    await userEvent.keyboard("{ArrowUp}"); // also works while closed, like a normal select
    expect(select).toHaveValue("a");
    expect(onValue.mock.calls.map((c) => c[0])).toEqual(["b", "d", "a", "d", "b", "a"]);
  });

  it("a placeholder is the empty choice: shown muted, selectable, and listed first", async () => {
    const onChange = vi.fn();
    function WithPlaceholder() {
      const [v, setV] = useState("");
      return <Select label="Occasion" placeholder="Select (optional)" options={OPTIONS} value={v} onChange={(e) => { setV(e.target.value); onChange(e.target.value); }} />;
    }
    render(<WithPlaceholder />);
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(trigger()).toHaveTextContent("Select (optional)");
    openList();
    expect([...list()!.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Select (optional)", "Alpha", "Bravo", "Charlie", "Delta"]);
    await userEvent.click(item("Bravo"));
    expect(trigger()).toHaveTextContent("Bravo");
    openList();
    await userEvent.click(item("Select (optional)"));
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(["b", ""]);
  });

  it("disabled: does not open and keeps its value", () => {
    render(<Controlled disabled />);
    expect(screen.getByRole("combobox")).toBeDisabled();
    openList();
    expect(list()).toBeNull();
  });

  it("uncontrolled: starts on the default (or first) option and keeps its own value", async () => {
    const { unmount } = render(<Select label="Letter" options={OPTIONS} defaultValue="b" />);
    expect(screen.getByRole("combobox")).toHaveValue("b");
    expect(trigger()).toHaveTextContent("Bravo");
    openList();
    await userEvent.click(item("Delta"));
    expect(screen.getByRole("combobox")).toHaveValue("d");
    expect(trigger()).toHaveTextContent("Delta");
    unmount();
    render(<Select label="Letter" options={OPTIONS} />);
    expect(trigger()).toHaveTextContent("Alpha");
  });

  it("works with userEvent.selectOptions and submits with its form like any select", async () => {
    const onSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return new FormData(e.currentTarget).get("letter"); });
    render(<form onSubmit={onSubmit}><Select label="Letter" name="letter" options={OPTIONS} defaultValue="a" /><button type="submit">Send</button></form>);
    await userEvent.selectOptions(screen.getByLabelText("Letter"), "d");
    expect(trigger()).toHaveTextContent("Delta");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSubmit.mock.results[0].value).toBe("d");
  });

  it("shows the error state and links the message to the control", () => {
    render(<Controlled error="Choose a letter" />);
    const select = screen.getByRole("combobox");
    expect(select).toBeInvalid();
    expect(select).toHaveAccessibleDescription(/Choose a letter/);
    expect(trigger().className).toMatch(/border-error/);
  });
});
