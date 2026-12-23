import { cn } from "@/lib/cn";

export type BarDatum = {
  /** Short label under the bar, e.g. "5 Oct". */
  label: string;
  /** Full label for assistive technology and the data table, e.g. "5 Oct 2026". */
  longLabel: string;
  value: number;
  /** The value as shown to people, e.g. "₹1,250". */
  display: string;
};

/**
 * Column chart for admin reports, drawn with plain elements and the design tokens (no chart library).
 *
 * - The scale always starts at zero and ends at the largest value, so heights are proportional.
 * - It is an image with a text summary for screen readers, followed by the same data as a real
 *   (visually hidden) table; nothing is conveyed by colour alone and each bar has its value on hover.
 * - With many bars the labels thin out and the chart scrolls sideways inside its own box, so the page
 *   never scrolls horizontally.
 * - An empty or all-zero dataset shows `empty` instead of flat bars.
 */
export function BarChart({ data, caption, valueHeader, empty, className }: {
  data: BarDatum[];
  /** What the chart shows, e.g. "Money received per day". */
  caption: string;
  /** Column header of the value in the data table, e.g. "Collected". */
  valueHeader: string;
  empty: string;
  className?: string;
}) {
  const max = Math.max(0, ...data.map((d) => d.value));
  if (data.length === 0 || max <= 0) {
    return <p className={cn("rounded-md bg-cream px-4 py-8 text-center text-body-sm text-ink-soft", className)}>{empty}</p>;
  }
  const peak = data.reduce((a, b) => (b.value > a.value ? b : a));
  // Show roughly eight labels however many bars there are.
  const every = Math.max(1, Math.ceil(data.length / 8));
  return (
    <figure className={cn("flex flex-col gap-2", className)}>
      <figcaption className="sr-only">
        {caption}. Highest: {peak.display} on {peak.longLabel}. The full figures are in the table that follows.
      </figcaption>
      <div className="overflow-x-auto pb-1">
        <div role="img" aria-label={`${caption}: column chart, ${data.length} ${data.length === 1 ? "day" : "days"}, highest ${peak.display}`}
          className="flex h-56 items-end justify-center gap-1 border-b border-line pt-6" style={{ minWidth: `${Math.max(data.length * 14, 0)}px` }}>
          {data.map((d, i) => (
            <div key={`${d.longLabel}-${i}`} className="group relative flex h-full max-w-24 min-w-2.5 flex-1 flex-col justify-end" title={`${d.longLabel}: ${d.display}`}>
              {data.length <= 14 ? (
                <span aria-hidden="true" className="mb-1 text-center text-[11px] leading-none whitespace-nowrap text-ink-soft tabular-nums">{d.value > 0 ? d.display : ""}</span>
              ) : null}
              <div aria-hidden="true" className={cn("w-full rounded-t-sm transition-colors", d.value > 0 ? "bg-brand-green group-hover:bg-brand-green-700" : "bg-line")}
                style={{ height: d.value > 0 ? `${Math.max((d.value / max) * 100, 1.5)}%` : "2px" }} />
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="flex justify-center gap-1 pt-1.5" style={{ minWidth: `${Math.max(data.length * 14, 0)}px` }}>
          {data.map((d, i) => (
            <span key={`${d.longLabel}-${i}`} className="max-w-24 min-w-2.5 flex-1 overflow-visible text-center text-[11px] leading-none whitespace-nowrap text-muted">
              {i % every === 0 ? d.label : ""}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">{valueHeader}</th></tr></thead>
        <tbody>{data.map((d, i) => <tr key={`${d.longLabel}-${i}`}><th scope="row">{d.longLabel}</th><td>{d.display}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export type ShareRow = { key: string; label: string; value: number; display: string; note?: string };

/**
 * A breakdown as labelled horizontal bars (pickup split, payment methods, statuses). Each row shows
 * its label, its figure and its share of the total as a percentage; the bar is decoration for that text.
 */
export function ShareList({ rows, label, empty }: { rows: ShareRow[]; label: string; empty: string }) {
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  if (rows.length === 0 || total <= 0) return <p className="text-body-sm text-ink-soft">{empty}</p>;
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {rows.map((r) => {
        const pct = Math.round((r.value / total) * 100);
        return (
          <li key={r.key} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-body-sm">
              <span className="text-ink">{r.label}{r.note ? <span className="text-muted"> · {r.note}</span> : null}</span>
              <span className="font-semibold text-ink tabular-nums">{r.display} <span className="font-normal text-muted">({pct}%)</span></span>
            </div>
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-cream">
              <div className="h-full rounded-full bg-brand-green" style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
