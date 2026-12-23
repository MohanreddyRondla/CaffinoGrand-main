"use client";

import { useEffect, useId, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { AlertIcon, CheckIcon, ChevronDownIcon } from "./icons";

/**
 * Form fields (02 Atoms → Input, Textarea, Select). Every field has a visible label, optional
 * helper text, an error message wired with aria-invalid / aria-describedby, and a required marker.
 */

type FieldShellProps = {
  label: string;
  hideLabel?: boolean;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  optional?: boolean;
  counter?: ReactNode;
};

function useFieldIds(id?: string) {
  const auto = useId();
  const fieldId = id ?? auto;
  return { fieldId, hintId: `${fieldId}-hint`, errorId: `${fieldId}-error` };
}

function FieldShell({ label, hideLabel, hint, error, required, optional, counter, fieldId, hintId, errorId, children }: FieldShellProps & {
  fieldId: string; hintId: string; errorId: string; children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className={cn("flex items-baseline justify-between gap-2", hideLabel && "sr-only")}>
        <label htmlFor={fieldId} className="text-label font-semibold text-ink">
          {label}
          {required ? <span className="ml-0.5 text-error" aria-hidden="true">*</span> : null}
        </label>
        {optional ? <span className="text-caption text-muted">Optional</span> : null}
      </div>
      {children}
      <div className="flex justify-between gap-3">
        {error ? (
          <p id={errorId} className="flex items-start gap-1.5 text-caption text-error motion-safe:animate-rise-in">
            <AlertIcon size={14} className="mt-px shrink-0" />
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="text-caption text-muted">{hint}</p>
        ) : <span />}
        {counter}
      </div>
    </div>
  );
}

const controlBase =
  "w-full rounded-md border bg-white text-body text-ink outline-none transition-colors placeholder:text-muted " +
  "focus:border-brand-green focus:ring-1 focus:ring-inset focus:ring-brand-green disabled:cursor-not-allowed disabled:bg-cream disabled:text-grey";

function describedBy(error: unknown, hint: unknown, errorId: string, hintId: string) {
  return error ? errorId : hint ? hintId : undefined;
}

type InputProps = FieldShellProps & Omit<InputHTMLAttributes<HTMLInputElement>, "prefix"> & {
  /** Fixed text before the value, e.g. "+91" or "₹". */
  prefix?: ReactNode;
  suffix?: ReactNode;
};

export function Input({ label, hideLabel, hint, error, required, optional, prefix, suffix, id, className, ...rest }: InputProps) {
  const ids = useFieldIds(id);
  return (
    <FieldShell {...{ label, hideLabel, hint, error, required, optional }} {...ids}>
      <div
        className={cn(
          "flex h-12 items-center rounded-md border bg-white transition-colors focus-within:border-brand-green focus-within:ring-1 focus-within:ring-inset focus-within:ring-brand-green",
          error ? "border-[1.5px] border-error" : "border-line",
          rest.disabled && "bg-cream",
        )}
      >
        {prefix ? <span className="ml-4 border-r border-line pr-3 text-body text-ink" aria-hidden="true">{prefix}</span> : null}
        <input
          {...rest}
          id={ids.fieldId}
          required={required}
          aria-invalid={error ? true : undefined}
          // Its own error / hint first; otherwise a message elsewhere on the form (e.g. a sign-in error).
          aria-describedby={describedBy(error, hint, ids.errorId, ids.hintId) ?? rest["aria-describedby"]}
          className={cn("h-full min-w-0 flex-1 rounded-md bg-transparent px-4 text-body text-ink outline-none placeholder:text-muted disabled:cursor-not-allowed disabled:text-grey", className)}
        />
        {suffix ? <span className="px-3 text-muted">{suffix}</span> : null}
      </div>
    </FieldShell>
  );
}

type TextareaProps = FieldShellProps & TextareaHTMLAttributes<HTMLTextAreaElement>;

/** Textarea with an optional character counter (shown when maxLength is set). */
export function Textarea({ label, hideLabel, hint, error, required, optional, id, className, maxLength, value, rows = 4, ...rest }: TextareaProps) {
  const ids = useFieldIds(id);
  const length = typeof value === "string" ? value.length : 0;
  const counter = maxLength ? <span className="text-caption text-muted" aria-live="polite">{length}/{maxLength}</span> : null;
  return (
    <FieldShell {...{ label, hideLabel, hint, error, required, optional, counter }} {...ids}>
      <textarea
        {...rest}
        id={ids.fieldId}
        rows={rows}
        value={value}
        maxLength={maxLength}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(error, hint, ids.errorId, ids.hintId)}
        className={cn(controlBase, "resize-y px-4 py-3", error ? "border-[1.5px] border-error" : "border-line", className)}
      />
    </FieldShell>
  );
}

type SelectProps = FieldShellProps & SelectHTMLAttributes<HTMLSelectElement> & {
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  placeholder?: string;
  /** "field" (default): the form-field look. "pill": fully rounded with a soft shadow, for toolbars. */
  variant?: "field" | "pill";
};

const setNativeValue = (el: HTMLSelectElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("change", { bubbles: true }));
};

/**
 * The one dropdown for choosing a single value, used on every customer and admin page.
 *
 * It is a real `<select>` with the site's own trigger and option list drawn over it:
 * - The `<select>` stays the form control: it holds the value, fires the normal `onChange`, carries `name`,
 *   `required`, `disabled`, the label, the error and the hint, and is what the keyboard and screen readers use.
 *   So controlled and uncontrolled use, validation and form submission behave exactly as with a plain select.
 * - What people see is the styled trigger (selected value, chevron that turns when open) and a white option
 *   list with the selected option highlighted and ticked. The browser's own popup is never shown.
 * - Mouse / touch: tap the trigger to open, tap an option to choose, tap outside to close.
 * - Keyboard: ↑ ↓ Home End change the value (as a closed select does), Enter or Space opens and closes the
 *   list, Escape closes it, typing a letter jumps to a matching option, Tab moves on and closes it.
 * - The list opens upwards when there is more room above, scrolls when it is long, and is as wide as the
 *   trigger, so it cannot leave the screen.
 */
export function Select({ label, hideLabel, hint, error, required, optional, id, className, options, placeholder, variant = "field", onChange, onKeyDown, onBlur, ...rest }: SelectProps) {
  const ids = useFieldIds(id);
  const selectRef = useRef<HTMLSelectElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const all = useMemo(() => (placeholder ? [{ value: "", label: placeholder, disabled: false }, ...options] : options), [placeholder, options]);
  // Uncontrolled use: follow the select's own value (a select without a value shows its first option).
  const [own, setOwn] = useState(() => String(rest.defaultValue ?? all[0]?.value ?? ""));
  const value = rest.value !== undefined ? String(rest.value) : own;
  const current = all.find((o) => o.value === value);
  const disabled = !!rest.disabled;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    listRef.current?.querySelector<HTMLElement>('[data-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const toggle = () => {
    if (disabled) return;
    if (!open) {
      // Open upwards when the list would not fit below and there is more room above.
      const r = wrapRef.current?.getBoundingClientRect();
      const need = Math.min(all.length * 44 + 12, 280);
      if (r) setUp(window.innerHeight - r.bottom < need && r.top > window.innerHeight - r.bottom);
    }
    setOpen((o) => !o);
  };
  const choose = (v: string) => {
    if (selectRef.current && v !== value) setNativeValue(selectRef.current, v);
    setOpen(false);
    selectRef.current?.focus();
  };
  const step = (to: "next" | "prev" | "first" | "last") => {
    const enabled = all.filter((o) => !o.disabled);
    if (!enabled.length || !selectRef.current) return;
    const i = enabled.findIndex((o) => o.value === value);
    const next = to === "first" ? enabled[0] : to === "last" ? enabled[enabled.length - 1]
      : to === "next" ? enabled[Math.min(i + 1, enabled.length - 1)] : enabled[Math.max(i - 1, 0)];
    if (next.value !== value) setNativeValue(selectRef.current, next.value);
  };

  return (
    <FieldShell {...{ label, hideLabel, hint, error, required, optional }} {...ids}>
      <div ref={wrapRef} className="relative">
        <select
          {...rest}
          ref={selectRef}
          id={ids.fieldId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(error, hint, ids.errorId, ids.hintId)}
          onChange={(e) => { setOwn(e.target.value); onChange?.(e); }}
          onBlur={(e) => { setOpen(false); onBlur?.(e); }}
          // The browser's own popup is never opened: these keys drive the value and the styled list instead.
          onKeyDown={(e) => {
            onKeyDown?.(e);
            if (e.defaultPrevented || e.altKey && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (e.altKey) toggle(); else step(e.key === "ArrowDown" ? "next" : "prev");
            } else if (e.key === "Home" || e.key === "End") { e.preventDefault(); step(e.key === "Home" ? "first" : "last"); }
            else if (e.key === "Enter" || e.key === " " || e.key === "F4") { e.preventDefault(); toggle(); }
            else if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
          }}
          // Invisible and not clickable (so no browser popup on any device), but still the focusable, labelled
          // form control. Clicks and taps go to the trigger below, which hands focus back to it.
          className="peer pointer-events-none absolute inset-0 h-full w-full appearance-none opacity-0"
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>
          ))}
        </select>
        {/* Presentation only (the select above is what assistive technology reads). */}
        <div
          aria-hidden="true"
          data-select-trigger
          data-open={open || undefined}
          // preventDefault keeps focus where it is; the select then takes it, so the keyboard keeps working.
          onMouseDown={(e) => { e.preventDefault(); if (!disabled) selectRef.current?.focus(); toggle(); }}
          className={cn(
            disabled ? "cursor-not-allowed" : "cursor-pointer",
            "flex h-12 w-full items-center justify-between gap-2 border bg-white pr-3 text-body shadow-none transition-[border-color,box-shadow] duration-200",
            "peer-focus:border-brand-green peer-focus:ring-1 peer-focus:ring-inset peer-focus:ring-brand-green peer-disabled:bg-cream peer-disabled:text-grey",
            variant === "pill" ? "rounded-full pl-5 shadow-sm" : "rounded-md pl-4",
            error ? "border-[1.5px] border-error" : open ? "border-brand-green" : "border-line",
            current && current.value !== "" ? "text-ink" : placeholder ? "text-muted" : "text-ink",
            className,
          )}
        >
          <span className="min-w-0 truncate">{current?.label ?? placeholder ?? ""}</span>
          <ChevronDownIcon className={cn("shrink-0 text-ink-soft transition-transform duration-200", open && "rotate-180")} />
        </div>
        {open ? (
          <ul
            ref={listRef}
            aria-hidden="true"
            data-select-list
            // Keep focus on the select while the list is used with a mouse or finger.
            onMouseDown={(e) => e.preventDefault()}
            className={cn(
              "absolute inset-x-0 z-(--z-drawer) max-h-70 overflow-y-auto overscroll-contain rounded-lg border border-line bg-white p-1.5 shadow-lg motion-safe:animate-menu-in",
              up ? "bottom-full mb-1.5 origin-bottom" : "top-full mt-1.5 origin-top",
            )}
          >
            {all.map((o) => {
              const selected = o.value === value;
              return (
                <li
                  key={o.value}
                  data-value={o.value}
                  data-selected={selected}
                  onClick={o.disabled ? undefined : () => choose(o.value)}
                  className={cn(
                    "flex min-h-11 items-center justify-between gap-3 rounded-md px-3 py-2 text-body-sm transition-colors duration-150",
                    // Unavailable options stay readable (AA contrast); the cursor and the missing hover show they cannot be chosen.
                    o.disabled ? "cursor-not-allowed text-muted" : "cursor-pointer active:bg-line",
                    selected ? "bg-brand-green-soft font-semibold text-brand-green" : o.disabled ? "" : o.value === "" && placeholder ? "text-ink-soft hover:bg-cream" : "text-ink hover:bg-cream",
                  )}
                >
                  <span className="min-w-0 break-words">{o.label}</span>
                  {selected ? <CheckIcon size={16} className="shrink-0" /> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </FieldShell>
  );
}