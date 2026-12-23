"use client";

import { cleanIndianMobile } from "@/lib/auth";

type Props = {
  value: string;
  onChange: (digits: string) => void;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
};

/** Mobile number input with a fixed +91 prefix (design: "+91 | 10-digit mobile number"). */
export function PhoneField({ value, onChange, invalid, describedBy, autoFocus }: Props) {
  return (
    <div>
      <label htmlFor="phone" className="sr-only">
        Mobile number
      </label>
      <div
        className={`flex h-12 items-center rounded-md border-2 bg-white transition-colors focus-within:border-brand-green ${
          invalid ? "border-error" : "border-line"
        }`}
      >
        <span className="border-r border-line px-4 text-body text-ink" aria-hidden="true">
          +91
        </span>
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="10-digit mobile number"
          maxLength={14}
          autoFocus={autoFocus}
          value={value}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(cleanIndianMobile(e.target.value))}
          className="h-full min-w-0 flex-1 rounded-r-md bg-transparent px-3 text-body text-ink outline-none placeholder:text-muted"
        />
      </div>
    </div>
  );
}
