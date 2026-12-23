import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AlertIcon, CheckCircleIcon, InfoIcon } from "./icons";

export type AlertTone = "info" | "success" | "warning" | "error";

const tones: Record<AlertTone, { box: string; icon: string; Icon: typeof InfoIcon }> = {
  info: { box: "bg-info-bg text-ink", icon: "text-info", Icon: InfoIcon },
  success: { box: "bg-success-bg text-ink", icon: "text-success", Icon: CheckCircleIcon },
  warning: { box: "bg-warning-bg text-ink", icon: "text-warning", Icon: AlertIcon },
  error: { box: "bg-error-bg text-ink", icon: "text-error", Icon: AlertIcon },
};

/**
 * Inline message box (info, success, warning, error). Text is ink on the tinted background (AA in
 * every tone); the icon carries the tone colour and the text carries the meaning.
 * `role`: "alert" for errors that appear after an action, "status" for other live updates, none for
 * static notices that are part of the page.
 */
export function Alert({ tone = "info", title, children, action, role, id, className, size = "md" }: {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  /** Optional button or link shown after the text (stacks below on small screens). */
  action?: ReactNode;
  role?: "alert" | "status";
  id?: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const t = tones[tone];
  return (
    <div
      id={id}
      role={role}
      className={cn(
        "flex flex-col gap-3 rounded-md sm:flex-row sm:items-start",
        size === "sm" ? "px-3 py-2 text-body-sm" : "px-4 py-3 text-body-sm",
        t.box,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <t.Icon size={size === "sm" ? 16 : 18} className={cn("mt-0.5 shrink-0", t.icon)} />
        <div className="flex min-w-0 flex-col gap-0.5">
          {title ? <p className="font-semibold text-ink">{title}</p> : null}
          {children ? <div className="text-ink">{children}</div> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
