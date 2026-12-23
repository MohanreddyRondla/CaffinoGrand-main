import { cn } from "@/lib/cn";

export type DietType = "VEG" | "NON_VEG" | "EGG";

const labels: Record<DietType, string> = { VEG: "Vegetarian", NON_VEG: "Non-vegetarian", EGG: "Contains egg" };

/**
 * Indian food marker: square outline with a filled circle (veg, green) or triangle (non-veg, red),
 * as in the design. Shape differs as well as colour, and the meaning is given as text for screen
 * readers.
 */
export function DietMarker({ type, size = 16, className }: { type: DietType; size?: number; className?: string }) {
  const color = type === "VEG" ? "var(--color-veg)" : type === "NON_VEG" ? "var(--color-nonveg)" : "var(--color-warning)";
  return (
    <span className={cn("inline-flex shrink-0", className)} title={labels[type]}>
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <rect x="1" y="1" width="14" height="14" rx="2" fill="var(--color-white)" stroke={color} strokeWidth="1.5" />
        {type === "NON_VEG" ? <path d="M8 4.2l3.6 6.6H4.4L8 4.2z" fill={color} /> : <circle cx="8" cy="8" r="3.4" fill={color} />}
      </svg>
      <span className="sr-only">{labels[type]}</span>
    </span>
  );
}
