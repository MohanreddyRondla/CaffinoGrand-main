import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Reveal, RevealText } from "@/components/ui/Reveal";
import { cn } from "@/lib/cn";

export type Crumb = { label: string; href?: string };

/** Breadcrumb (02 Atoms 2.16): "Home / Menu / Cart", 12px grey; the last item is the current page. */
export function Breadcrumb({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex flex-wrap items-center text-caption text-muted">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex items-center">
              {c.href && !last ? (
                <Link href={c.href} className="hover:text-brand-green hover:underline">{c.label}</Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={last ? "text-ink-soft" : undefined}>{c.label}</span>
              )}
              {!last ? <span aria-hidden="true" className="px-1">/</span> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Customer inner-page header (4.16): cream band, breadcrumb, H1, subtitle. */
export function PageHeader({ title, subtitle, breadcrumb, className }: { title: string; subtitle?: ReactNode; breadcrumb?: Crumb[]; className?: string }) {
  return (
    <section className={cn("border-b border-line bg-warm-white", className)}>
      <div className="container-page flex flex-col gap-2 py-8 lg:py-10">
        {breadcrumb ? <Breadcrumb items={breadcrumb} /> : null}
        {/* The page title reveals word by word on load; the subtitle follows it. */}
        <h1 className="font-display text-h2 font-bold text-ink lg:text-h1 lg:tracking-[-0.25px]"><RevealText immediate text={title} /></h1>
        {subtitle ? <p className="hero-in text-body text-ink-soft" style={{ "--stagger": 3 } as CSSProperties}>{subtitle}</p> : null}
      </div>
    </section>
  );
}

/**
 * Section header used by every homepage section (left-aligned): small gold eyebrow, serif title with a short
 * gold underline, one-line subtitle, and an optional "See all →" link on the right of the same row.
 * `tone="dark"` is for deep-green sections. `children` renders below (e.g. category pill tabs).
 */
export function SectionHeader({ id, eyebrow, title, subtitle, actionLabel, actionHref, tone = "light", children, className }: {
  id?: string; eyebrow?: string; title: string; subtitle?: ReactNode; actionLabel?: string; actionHref?: string;
  tone?: "light" | "dark"; children?: ReactNode; className?: string;
}) {
  const dark = tone === "dark";
  // One grid for every section: text on the left, the link on the right, both resting on the same bottom line.
  // Spacing: eyebrow → 8 → title (+ underline) → 8 → subtitle → 16 → chips. The section adds 32px below.
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-6 gap-y-4", className)}>
      <div className="flex min-w-0 flex-col gap-1.5 sm:gap-2">
        {eyebrow ? <p className={cn("eyebrow", dark ? "text-brand-gold" : "text-brand-gold-ink")}>{eyebrow}</p> : null}
        <h2 id={id} className={cn("font-display text-[clamp(1.5rem,1.1rem+1.8vw,2.25rem)] leading-[1.2] font-bold text-balance", dark ? "text-white" : "text-ink")}>
          <RevealText text={title} />
        </h2>
        <span aria-hidden="true" className="h-[3px] w-10 rounded-full bg-brand-gold" />
        {/* Phones: the title alone (with its link beside it), so a section starts closer to its content. */}
        {subtitle ? <Reveal as="p" variant="fade" delay={140} className={cn("text-body max-sm:hidden", dark ? "text-white/85" : "text-ink-soft")}>{subtitle}</Reveal> : null}
      </div>
      {actionLabel && actionHref ? (
        <Link href={actionHref} className={cn("group/link inline-flex min-h-11 items-end gap-1.5 rounded-sm text-body font-semibold whitespace-nowrap underline-offset-4 hover:underline", dark ? "text-brand-gold" : "text-brand-green")}>
          {actionLabel}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mb-[3px] transition-transform duration-200 ease-(--ease-smooth) group-hover/link:translate-x-[3px] motion-reduce:transform-none"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
      ) : null}
      {children ? <div className="col-span-full">{children}</div> : null}
    </div>
  );
}
/** Section heading (3.1): centred title between two 40×3 gold rules, optional subtitle. (Component gallery only; pages use SectionHeader.) */
export function SectionHeading({ title, subtitle, as: Tag = "h2", id, className }: { title: string; subtitle?: ReactNode; as?: "h1" | "h2" | "h3"; id?: string; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 text-center", className)}>
      {/* Spec gap is 20; 16 below 640px so "Explore Our Menu" (real Playfair metrics) stays on one line at 390px as designed. */}
      {/* max-w-full + min-w-0: a long title wraps between the rules on a narrow phone instead of widening the page. */}
      <div className="flex max-w-full items-center gap-4 sm:gap-5">
        <span aria-hidden="true" className="h-[3px] w-10 shrink-0 rounded-full bg-brand-gold" />
        <Tag id={id} className="min-w-0 font-display text-h3 font-bold text-balance text-ink md:text-h2"><RevealText text={title} /></Tag>
        <span aria-hidden="true" className="h-[3px] w-10 shrink-0 rounded-full bg-brand-gold" />
      </div>
      {subtitle ? <Reveal as="p" variant="fade" delay={250} className="text-body text-ink-soft">{subtitle}</Reveal> : null}
    </div>
  );
}

/** Page section with the standard container and vertical rhythm. */
export function PageContainer({ children, className, as: Tag = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "main" }) {
  return <Tag className={cn("container-page py-12 lg:py-20", className)}>{children}</Tag>;
}
