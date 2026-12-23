"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type DropdownItem = {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
};

/**
 * Menu button (WAI-ARIA menu pattern): opens with click, Enter, Space or ArrowDown; arrow keys (and Home / End)
 * move between items; Esc closes and returns focus to the button; clicking outside closes it. The menu fades and
 * drops 4px in (150ms; none with reduced motion) and closes at once.
 */
export function Dropdown({ trigger, label, items, align = "end", triggerClassName }: {
  trigger: ReactNode; label: string; items: DropdownItem[]; align?: "start" | "end"; triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && !buttonRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    itemRefs.current.find((el) => el && !el.disabled)?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function moveFocus(delta: number) {
    const enabled = itemRefs.current.filter((el): el is HTMLButtonElement => !!el && !el.disabled);
    const index = enabled.indexOf(document.activeElement as HTMLButtonElement);
    enabled[(index + delta + enabled.length) % enabled.length]?.focus();
  }

  function focusEdge(edge: "first" | "last") {
    const enabled = itemRefs.current.filter((el): el is HTMLButtonElement => !!el && !el.disabled);
    (edge === "first" ? enabled[0] : enabled[enabled.length - 1])?.focus();
  }

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div className="relative inline-flex">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); moveFocus(1); }
            else if (e.key === "ArrowUp") { e.preventDefault(); moveFocus(-1); }
            else if (e.key === "Home") { e.preventDefault(); focusEdge("first"); }
            else if (e.key === "End") { e.preventDefault(); focusEdge("last"); }
            else if (e.key === "Escape") { e.preventDefault(); close(); }
            else if (e.key === "Tab") setOpen(false);
          }}
          className={cn(
            "absolute top-full z-(--z-drawer) mt-2 min-w-48 rounded-lg border border-line bg-white py-1.5 shadow-md motion-safe:animate-menu-in",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item, i) => (
            <button
              key={item.key}
              ref={(el) => { itemRefs.current[i] = el; }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                // Back to the menu button first (menu-button pattern), so a dialog the item opens returns focus there.
                buttonRef.current?.focus();
                item.onSelect();
              }}
              className={cn(
                "flex min-h-11 w-full items-center gap-2.5 px-4 py-2 text-left text-body-sm transition-colors hover:bg-cream focus:bg-cream active:bg-line disabled:cursor-not-allowed disabled:text-grey",
                item.tone === "danger" ? "text-error" : "text-ink",
              )}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
