"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Checkbox, Radio group, Toggle switch and filter Chip (02 Atoms). All keyboard operable. */

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode; description?: ReactNode; error?: string | null };

export function Checkbox({ label, description, error, id, className, ...rest }: CheckboxProps) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <label htmlFor={cid} className={cn("flex cursor-pointer items-start gap-3 py-1", className)}>
      <input
        {...rest}
        id={cid}
        type="checkbox"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${cid}-error` : undefined}
        className="mt-0.5 size-5 shrink-0 cursor-pointer rounded-sm border-line accent-brand-green disabled:cursor-not-allowed"
      />
      <span className="flex flex-col">
        <span className="text-body-sm text-ink">{label}</span>
        {description ? <span className="text-caption text-muted">{description}</span> : null}
        {error ? <span id={`${cid}-error`} className="text-caption text-error">{error}</span> : null}
      </span>
    </label>
  );
}

type RadioOption = { value: string; label: ReactNode; description?: ReactNode; disabled?: boolean };

/**
 * Radio group. `variant="card"` renders the bordered option cards used for "How will you collect?"
 * (Self pickup / Drive-in / Delivery – Coming soon).
 */
export function RadioGroup({ legend, name, value, onChange, options, variant = "plain", error, className }: {
  legend: string; name: string; value: string | null; onChange: (value: string) => void;
  options: RadioOption[]; variant?: "plain" | "card"; error?: string | null; className?: string;
}) {
  return (
    <fieldset className={className} aria-invalid={error ? true : undefined}>
      <legend className="mb-2 text-label font-semibold text-ink">{legend}</legend>
      <div className={cn(variant === "card" ? "grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" : "flex flex-col gap-2")}>
        {options.map((o) => {
          const checked = value === o.value;
          return (
            <label
              key={o.value}
              className={cn(
                "flex cursor-pointer items-start gap-3",
                variant === "card" && "rounded-lg border bg-white p-4 transition-colors",
                variant === "card" && (checked ? "border-brand-green bg-brand-green-soft/40 ring-1 ring-inset ring-brand-green" : "border-line hover:border-brand-green/60"),
                o.disabled && "cursor-not-allowed opacity-60",
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                disabled={o.disabled}
                onChange={() => onChange(o.value)}
                className="mt-0.5 size-5 shrink-0 accent-brand-green"
              />
              <span className="flex flex-col">
                <span className="text-body-sm font-semibold text-ink">{o.label}</span>
                {o.description ? <span className="text-caption text-ink-soft">{o.description}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
      {error ? <p className="mt-1.5 text-caption text-error">{error}</p> : null}
    </fieldset>
  );
}

/** On/off switch (admin "Accepting orders", settings toggles). */
export function Toggle({ checked, onChange, label, description, disabled, hideLabel }: {
  checked: boolean; onChange: (checked: boolean) => void; label: string; description?: string; disabled?: boolean; hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div className={cn("flex flex-col", hideLabel && "sr-only")}>
        <span id={`${id}-label`} className="text-body-sm font-semibold text-ink">{label}</span>
        {description ? <span id={`${id}-desc`} className="text-caption text-muted">{description}</span> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        // 60×44 touch target around the designed 36×20 track.
        className="-m-3 inline-flex shrink-0 items-center rounded-full p-3 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span aria-hidden="true" className={cn("inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors", checked ? "bg-brand-green" : "bg-grey")}>
          <span className={cn("inline-block size-4 rounded-full bg-white transition-transform", checked ? "translate-x-4" : "translate-x-0")} />
        </span>
      </button>
    </div>
  );
}

/** Filter chip (Menu: All / Veg only / Non-veg / Available now; admin tabs). */
export function Chip({ selected, onClick, children, disabled, count, size = "md" }: {
  selected: boolean; onClick: () => void; children: ReactNode; disabled?: boolean; count?: number;
  /** md: 33px (spec). lg: 44px touch target (kitchen board tabs). */
  size?: "md" | "lg";
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 text-label font-semibold whitespace-nowrap transition-[color,background-color,border-color,transform]",
        "enabled:active:translate-y-px motion-reduce:enabled:active:translate-y-0 disabled:cursor-not-allowed disabled:border-line disabled:bg-cream disabled:text-grey",
        selected
          ? "border-brand-green bg-brand-green text-white enabled:hover:border-brand-green-700 enabled:hover:bg-brand-green-700"
          : "border-line bg-white text-ink enabled:hover:border-brand-green enabled:hover:bg-brand-green-soft",
        // md keeps the 33px spec look; an invisible ::before makes the tap area 44px (WCAG 2.5.5).
        size === "lg" ? "h-11" : "relative h-chip before:absolute before:inset-x-0 before:-inset-y-[5.5px] before:content-['']",
      )}
    >
      {children}
      {count !== undefined ? <span className={cn("text-caption", selected ? "text-white/85" : disabled ? "text-grey" : "text-muted")}>({count})</span> : null}
    </button>
  );
}
