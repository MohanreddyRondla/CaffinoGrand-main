import { cn } from "@/lib/cn";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

/** Page numbers with ellipses: 1 … 4 5 6 … 20. */
export function pageWindow(page: number, total: number): Array<number | "…"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, page - 1, page, page + 1].filter((p) => p >= 1 && p <= total));
  const sorted = [...pages].sort((a, b) => a - b);
  const out: Array<number | "…"> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("…");
    out.push(p);
  });
  return out;
}

/** Pagination for admin tables. Pages are 1-based. */
export function Pagination({ page, totalPages, onPageChange, totalItems, pageSize, className }: {
  page: number; totalPages: number; onPageChange: (page: number) => void; totalItems?: number; pageSize?: number; className?: string;
}) {
  if (totalPages <= 1 && totalItems === undefined) return null;
  const from = totalItems !== undefined && pageSize ? (page - 1) * pageSize + 1 : null;
  const to = totalItems !== undefined && pageSize ? Math.min(page * pageSize, totalItems) : null;
  const btn = "inline-flex size-9 items-center justify-center rounded-md text-body-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <nav aria-label="Pagination" className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      {from !== null ? (
        <p className="text-body-sm text-ink-soft">
          Showing {totalItems === 0 ? 0 : from}–{to} of {totalItems}
        </p>
      ) : <span />}
      <div className="flex items-center gap-1">
        <button type="button" className={cn(btn, "text-ink enabled:hover:bg-cream enabled:active:bg-line")} disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
          <ChevronLeftIcon size={18} />
        </button>
        {pageWindow(page, Math.max(totalPages, 1)).map((p, i) =>
          p === "…" ? (
            <span key={`gap-${i}`} className="px-1 text-grey" aria-hidden="true">…</span>
          ) : (
            <button
              key={p}
              type="button"
              aria-current={p === page ? "page" : undefined}
              aria-label={`Page ${p}`}
              onClick={() => onPageChange(p)}
              className={cn(btn, p === page ? "bg-brand-green text-white" : "text-ink enabled:hover:bg-cream enabled:active:bg-line")}
            >
              {p}
            </button>
          ),
        )}
        <button type="button" className={cn(btn, "text-ink enabled:hover:bg-cream enabled:active:bg-line")} disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label="Next page">
          <ChevronRightIcon size={18} />
        </button>
      </div>
    </nav>
  );
}
