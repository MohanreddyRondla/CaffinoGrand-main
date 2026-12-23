import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CheckIcon } from "./icons";

/**
 * Numbered step card for multi-step customer forms (checkout, table booking, party hall enquiry).
 * When `done` is true the number becomes a tick and screen readers hear "(complete)" in the heading,
 * so progress is visible at a glance and not by colour alone. `idPrefix` keeps heading ids unique.
 */
export function FormStep({ n, title, subtitle, done, idPrefix = "step", children }: {
  n: number;
  title: string;
  subtitle?: ReactNode;
  done?: boolean;
  idPrefix?: string;
  children: ReactNode;
}) {
  const id = `${idPrefix}-${n}`;
  return (
    <section aria-labelledby={id} className="rounded-xl border border-line bg-white p-4 shadow-sm md:p-6">
      <div className="mb-4 flex items-start gap-3 md:mb-5 md:gap-4">
        <span
          aria-hidden="true"
          className={cn(
            "mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-caption font-bold transition-colors",
            done ? "bg-brand-green text-white" : "border-2 border-brand-green bg-white text-brand-green",
          )}
        >
          {done ? <CheckIcon size={16} /> : n}
        </span>
        <div className="flex flex-col gap-0.5">
          <h2 id={id} className="font-display text-h4 font-bold text-ink">
            {title}
            {done ? <span className="sr-only"> (complete)</span> : null}
          </h2>
          {subtitle ? <p className="text-body-sm text-ink-soft">{subtitle}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}
