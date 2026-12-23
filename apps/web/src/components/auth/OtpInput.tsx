"use client";

import { useRef } from "react";

type Props = {
  length?: number;
  value: string;
  onChange: (code: string) => void;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
};

/**
 * Six single-digit boxes (design: "Enter the OTP"). Typing advances, Backspace goes back,
 * pasting a full code fills every box, and the browser can autofill the SMS code
 * (autocomplete="one-time-code").
 */
export function OtpInput({ length = 6, value, onChange, invalid, describedBy, disabled }: Props) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  function setAt(index: number, digit: string) {
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join("").slice(0, length));
  }

  function focus(index: number) {
    refs.current[Math.max(0, Math.min(length - 1, index))]?.focus();
  }

  return (
    <fieldset className="flex justify-between gap-2" aria-describedby={describedBy} disabled={disabled}>
      <legend className="sr-only">One-time password</legend>
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={length}
          aria-label={`Digit ${i + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          autoFocus={i === 0}
          value={digit}
          placeholder="–"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "");
            if (typed.length > 1) {
              // Paste or SMS autofill into one box: spread across the boxes.
              const merged = (digits.slice(0, i).join("") + typed).slice(0, length);
              onChange(merged);
              focus(merged.length);
              return;
            }
            setAt(i, typed);
            if (typed) focus(i + 1);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i]) {
              e.preventDefault();
              setAt(i - 1, "");
              focus(i - 1);
            } else if (e.key === "ArrowLeft") {
              focus(i - 1);
            } else if (e.key === "ArrowRight") {
              focus(i + 1);
            }
          }}
          className={`h-14 w-full max-w-12 rounded-md border bg-white text-center text-h4 font-semibold text-ink outline-none transition-colors placeholder:text-line focus:border-2 focus:border-brand-green ${
            invalid ? "border-error" : digit ? "border-ink-soft" : "border-line"
          }`}
        />
      ))}
    </fieldset>
  );
}
