import type { ElementType, HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Surface card: white, 1px line border, radius 12 (lg). One primitive instead of hand-rolled
 * `rounded-* border border-line bg-white` boxes.
 * - padding: none (lists and tables manage their own), sm 16, md 20 (default), lg 24.
 * - raised: adds shadow-sm, for cards that sit on cream or need lift.
 */
export function Card({ as: Tag = "div", padding = "md", raised = false, className, children, ...rest }: HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  padding?: "none" | "sm" | "md" | "lg";
  raised?: boolean;
  children?: ReactNode;
}) {
  return (
    <Tag
      {...rest}
      className={cn(
        "rounded-lg border border-line bg-white",
        padding === "sm" ? "p-4" : padding === "md" ? "p-5" : padding === "lg" ? "p-6" : "",
        raised && "shadow-sm",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
