import { cn } from "@/lib/cn";

/** Indeterminate spinner. Decorative unless `label` is given. */
export function Spinner({ size = 16, label, className }: { size?: number; label?: string; className?: string }) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ width: size, height: size }}
      className={cn("inline-block shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent", className)}
    />
  );
}

/** Full-screen blocking overlay for short operations (e.g. placing an order). */
export function LoadingOverlay({ show, label = "Please wait…" }: { show: boolean; label?: string }) {
  if (!show) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-0 z-(--z-overlay) flex items-center justify-center bg-warm-white/80 backdrop-blur-[2px]">
      <div className="flex items-center gap-3 rounded-xl border border-line bg-white px-5 py-4 text-body font-medium text-ink shadow-md">
        <Spinner size={20} className="text-brand-green" />
        {label}
      </div>
    </div>
  );
}
