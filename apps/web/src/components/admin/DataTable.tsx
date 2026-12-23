import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** CSS width on desktop, e.g. "90px". */
  width?: string;
  align?: "left" | "right" | "center";
  /** Hide this column in the mobile card view (it is still in the desktop table). */
  hideOnMobile?: boolean;
  /** Use as the bold title line of the mobile card. */
  primary?: boolean;
};

/**
 * Admin data table (3.17). Desktop: real <table> with a cream header row (12px grey, sentence
 * case), 14px body rows with dividers. Below 768px each row becomes a stacked card with
 * label/value pairs, so nothing scrolls sideways. Rows can carry permission-aware actions via
 * `rowActions` (wrap actions in <Can permission=…>).
 */
export function DataTable<T>({ columns, rows, rowKey, caption, loading, emptyTitle = "Nothing here yet", emptyDescription, rowActions, isSelected, className }: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  rowActions?: (row: T) => ReactNode;
  /** Highlights the row whose detail is open (soft green, as in the Party Hall design). */
  isSelected?: (row: T) => boolean;
  className?: string;
}) {
  if (!loading && rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} className={cn("m-4", className)} />;
  }
  const align = (a?: Column<T>["align"]) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");
  const skeletonRows = Array.from({ length: 4 }, (_, i) => i);

  return (
    <div className={className} aria-busy={loading || undefined}>
      {/* Desktop / tablet */}
      <table className="hidden w-full border-collapse text-body-sm md:table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-cream">
            {columns.map((c) => (
              <th key={c.key} scope="col" style={{ width: c.width }} className={cn("px-5 py-3 text-caption font-normal text-muted", align(c.align))}>
                {c.header}
              </th>
            ))}
            {rowActions ? <th scope="col" className="px-5 py-3 text-right text-caption font-normal whitespace-nowrap text-muted">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {loading
            ? skeletonRows.map((i) => (
                <tr key={i} className="border-t border-line">
                  {columns.map((c) => (
                    <td key={c.key} className="px-5 py-3"><Skeleton className="h-4 w-3/4" /></td>
                  ))}
                  {rowActions ? <td /> : null}
                </tr>
              ))
            : rows.map((row) => (
                <tr key={rowKey(row)} data-selected={isSelected?.(row) || undefined} className={cn("border-t border-line text-ink", isSelected?.(row) ? "bg-brand-green-soft" : "hover:bg-warm-white")}>
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-5 py-3 align-middle", align(c.align))}>{c.cell(row)}</td>
                  ))}
                  {rowActions ? <td className="px-5 py-3 text-right"><div className="inline-flex flex-wrap justify-end gap-2">{rowActions(row)}</div></td> : null}
                </tr>
              ))}
        </tbody>
      </table>

      {/* Mobile cards */}
      <ul className="flex flex-col gap-3 p-3 md:hidden" aria-label={caption}>
        {loading
          ? skeletonRows.map((i) => <li key={i}><Skeleton className="h-24" /></li>)
          : rows.map((row) => {
              const primary = columns.find((c) => c.primary) ?? columns[0];
              return (
                <li key={rowKey(row)} data-selected={isSelected?.(row) || undefined} className={cn("flex flex-col gap-2 rounded-md border p-3.5", isSelected?.(row) ? "border-brand-green bg-brand-green-soft" : "border-line bg-white")}>
                  <div className="text-body font-semibold text-ink">{primary.cell(row)}</div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-sm">
                    {columns.filter((c) => c !== primary && !c.hideOnMobile).map((c) => (
                      <div key={c.key} className="contents">
                        <dt className="text-muted">{c.header}</dt>
                        <dd className="text-ink">{c.cell(row)}</dd>
                      </div>
                    ))}
                  </dl>
                  {rowActions ? <div className="flex gap-2 pt-1 [&>*]:flex-1">{rowActions(row)}</div> : null}
                </li>
              );
            })}
      </ul>
    </div>
  );
}
