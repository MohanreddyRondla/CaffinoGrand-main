import Link from "next/link";
import { useId, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Feedback";
import type { IconProps } from "@/components/ui/icons";

const staggerStyle = (n?: number) => (n !== undefined ? ({ "--stagger": n } as CSSProperties) : undefined);

/**
 * KPI / stat card (3.16): white, radius 12, padding 20 and at least 138px (16 and 120px on phones, two per row). Label 14 and an 18px green icon in a
 * soft chip; value Inter 36/700 tabular figures (admin typography: Inter only); meta line 12.
 * - A null value shows a quiet "—" (never an invented figure) with a neutral "not connected" pill.
 * - A number counts up when it arrives (AnimatedNumber; instant with reduced motion); `format` renders it
 *   (e.g. money). Any other node is shown as is.
 * - `href` makes the whole card a link to the screen behind the figure, with a hover lift.
 * - `stagger` (0–5) orders its entrance on the overview.
 */
export function StatCard({ icon: Icon, label, value, meta, loading, href, linkLabel, format, stagger, className }: {
  icon?: ComponentType<IconProps>;
  label: string;
  value: ReactNode | number | null;
  meta?: ReactNode;
  loading?: boolean;
  /** Screen behind the figure (only when the staff member may open it). */
  href?: string;
  /** Where the link goes, read after the label (e.g. "open the orders board"). */
  linkLabel?: string;
  format?: (n: number) => string;
  stagger?: number;
  className?: string;
}) {
  const missing = value === null || value === undefined;
  return (
    <Card
      padding="none"
      className={cn(
        "relative flex min-h-[120px] flex-col gap-3 p-4 sm:min-h-[138px] sm:p-5",
        stagger !== undefined && "stagger motion-safe:animate-rise-in",
        href && "hover-lift hover:border-brand-green/40 hover:shadow-md",
        className,
      )}
      style={staggerStyle(stagger)}
      aria-busy={loading || undefined}
    >
      <div className="flex items-start justify-between gap-3">
        {href ? (
          <Link href={href} className="rounded-sm text-body-sm font-medium text-ink-soft after:absolute after:inset-0 after:rounded-lg">
            {label}
            {linkLabel ? <span className="sr-only">, {linkLabel}</span> : null}
          </Link>
        ) : (
          <p className="text-body-sm font-medium text-ink-soft">{label}</p>
        )}
        {Icon ? (
          <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-brand-green-soft text-brand-green">
            <Icon size={18} />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="mt-auto h-10 w-24" />
      ) : (
        <p className={cn("mt-auto text-h2 leading-none font-bold tabular-nums", missing ? "text-grey" : "text-ink")}>
          {missing ? (
            <>
              <span aria-hidden="true">—</span>
              <span className="sr-only">Not available</span>
            </>
          ) : typeof value === "number" ? (
            <AnimatedNumber value={value} format={format} />
          ) : (
            value
          )}
        </p>
      )}
      {meta ? (
        missing && !loading ? (
          <p className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-cream px-2.5 py-1 text-caption leading-tight font-medium text-ink-soft">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-grey" />
            {meta}
          </p>
        ) : (
          <p className="text-caption text-muted">{meta}</p>
        )
      ) : null}
    </Card>
  );
}

/**
 * Empty or "lives on another screen" state inside an admin panel: an icon that settles in once, an Inter
 * title and text (admin typography), and one clear action at the bottom, so actions line up across a row.
 */
export function PanelEmpty({ icon, title, description, action, stagger }: {
  icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode; stagger?: number;
}) {
  return (
    <div className="flex flex-1 flex-col items-start gap-3 px-5 pb-5">
      {icon ? (
        <span
          aria-hidden="true"
          style={staggerStyle(stagger)}
          className="stagger inline-flex size-11 items-center justify-center rounded-full bg-brand-green-soft text-brand-green motion-safe:animate-pop-in"
        >
          {icon}
        </span>
      ) : null}
      <div className="flex flex-col gap-1">
        <h3 className="text-body-lg leading-snug font-semibold text-ink">{title}</h3>
        {description ? <p className="text-body-sm text-ink-soft">{description}</p> : null}
      </div>
      {action ? <div className="mt-auto pt-2">{action}</div> : null}
    </div>
  );
}

/**
 * Panel (3.17): white card, radius 12, head with title (Inter 22/600) and an optional action link.
 * `stagger` (0–5) orders its entrance on the overview.
 */
export function AdminPanel({ title, action, children, className, bodyClassName, stagger }: {
  title: string; action?: { label: string; href: string }; children: ReactNode; className?: string; bodyClassName?: string; stagger?: number;
}) {
  // The section is named by its heading, so it is a labelled region for assistive technology.
  const headingId = useId();
  return (
    <Card
      as="section"
      padding="none"
      aria-labelledby={headingId}
      style={staggerStyle(stagger)}
      className={cn("flex flex-col overflow-hidden", stagger !== undefined && "stagger motion-safe:animate-rise-in", className)}
    >
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 id={headingId} className="text-h4 font-semibold text-ink">{title}</h2>
        {action ? <Link href={action.href} className="rounded-sm text-body font-semibold text-brand-green hover:underline">{action.label}</Link> : null}
      </div>
      <div className={cn("flex flex-1 flex-col", bodyClassName)}>{children}</div>
    </Card>
  );
}
