import Link, { type LinkProps } from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ArrowRightIcon } from "./icons";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "outline" | "outline-light" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

/*
 * States: hover (darker fill / tint), pressed (`active:` nudges 1px down; no movement with reduced
 * motion), disabled (spec: line fill or border with grey text; never only a fade), loading (spinner,
 * label kept, aria-busy, clicks blocked). Keyboard focus is the global 2px ring (globals.css).
 */
const base =
  "group/btn inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap transition-[color,background-color,border-color,transform] " +
  "enabled:active:translate-y-px motion-reduce:enabled:active:translate-y-0 disabled:cursor-not-allowed aria-disabled:cursor-not-allowed";

const variants: Record<ButtonVariant, string> = {
  // Gold CTA with charcoal text: never white on gold (Foundations contrast rule).
  primary: "bg-brand-gold text-ink hover:bg-brand-gold-hover active:bg-brand-gold-hover disabled:bg-line disabled:text-grey",
  secondary: "bg-brand-green text-white hover:bg-brand-green-700 active:bg-brand-green-deep disabled:bg-line disabled:text-grey",
  outline:
    "border-[1.5px] border-brand-green bg-transparent text-brand-green hover:bg-brand-green-soft active:bg-brand-green-soft-hover " +
    "disabled:border-line disabled:bg-transparent disabled:text-grey",
  // For dark green sections (hero "Book a Table", mobile drawer "Login with OTP").
  "outline-light": "border-[1.5px] border-brand-gold bg-transparent text-white hover:bg-white/10 active:bg-white/15 disabled:opacity-50",
  ghost: "bg-transparent text-brand-green hover:bg-brand-green-soft active:bg-brand-green-soft-hover disabled:bg-transparent disabled:text-grey",
  danger: "bg-error text-white hover:bg-error-hover active:bg-error-hover disabled:bg-line disabled:text-grey",
};

/** The call-to-action arrow slides 2px forward on hover (not when disabled, not with reduced motion). */
const arrowMotion = "transition-transform duration-200 group-hover/btn:translate-x-0.5 group-disabled/btn:translate-x-0 motion-reduce:transform-none";

const sizes: Record<ButtonSize, string> = {
  // md: 48px, padding 24, Inter 16/600. sm: 35px, padding 16, Inter 13/600 (card "Add to Cart", table actions).
  md: "h-12 px-6 text-body",
  // The invisible ::before extends the tap area to 44px (WCAG 2.5.5) without changing the 35px look.
  sm: "relative h-btn-sm px-4 text-label before:absolute before:inset-x-0 before:-inset-y-[4.5px] before:content-['']",
};

export function buttonClasses({ variant = "primary", size = "md", fullWidth = false, className }: {
  variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; className?: string;
} = {}) {
  return cn(base, variants[variant], sizes[size], fullWidth && "w-full", className);
}

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  /** Trailing arrow, as on the design's call-to-action buttons. */
  arrow?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  children: ReactNode;
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & CommonProps & { loading?: boolean };

/** Button from the design system (02 Atoms). Loading keeps the label and sets aria-busy. */
export function Button({ variant, size, fullWidth, arrow, iconLeft, iconRight, loading, className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, fullWidth, className })}
    >
      {loading ? <Spinner size={size === "sm" ? 14 : 16} /> : iconLeft}
      <span>{children}</span>
      {!loading && (iconRight ?? (arrow ? <ArrowRightIcon size={size === "sm" ? 16 : 20} className={arrowMotion} /> : null))}
    </button>
  );
}

type ButtonLinkProps = CommonProps & LinkProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps | "children">;

/** A link that looks like a button (navigation, not an action). */
export function ButtonLink({ variant, size, fullWidth, arrow, iconLeft, iconRight, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link {...rest} className={buttonClasses({ variant, size, fullWidth, className })}>
      {iconLeft}
      <span>{children}</span>
      {iconRight ?? (arrow ? <ArrowRightIcon size={size === "sm" ? 16 : 20} className={arrowMotion} /> : null)}
    </Link>
  );
}

export type IconButtonVariant = "ghost" | "outline" | "secondary" | "primary";

const iconVariants: Record<IconButtonVariant, { light: string; dark: string }> = {
  ghost: { light: "text-ink-soft hover:bg-cream hover:text-ink active:bg-line", dark: "text-white hover:bg-white/10 active:bg-white/15" },
  outline: { light: "border border-line bg-white text-ink hover:border-brand-green active:bg-cream", dark: "border border-white/40 text-white hover:bg-white/10 active:bg-white/15" },
  secondary: { light: "bg-brand-green text-white hover:bg-brand-green-700 active:bg-brand-green-deep", dark: "bg-brand-green text-white hover:bg-brand-green-700 active:bg-brand-green-700" },
  primary: { light: "bg-brand-gold text-ink hover:bg-brand-gold-hover active:bg-brand-gold-hover", dark: "bg-brand-gold text-ink hover:bg-brand-gold-hover active:bg-brand-gold-hover" },
};

/**
 * Round icon-only button. `label` is required: it is the accessible name (no `title`, so screen
 * readers don't hear it twice). Sizes: md 44 (touch target), sm 36 (dense toolbars, design 2.2).
 * `tone="dark"` is for deep-green bars and drawers.
 */
export function IconButton({ label, children, className, tone = "light", variant = "ghost", size = "md", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string; children: ReactNode; tone?: "light" | "dark"; variant?: IconButtonVariant; size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      {...rest}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full transition-[color,background-color,border-color,transform]",
        "enabled:active:translate-y-px motion-reduce:enabled:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "size-9" : "size-11",
        iconVariants[variant][tone],
        className,
      )}
    >
      {children}
    </button>
  );
}
