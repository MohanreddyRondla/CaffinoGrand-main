import { StatusBadge } from "@/components/ui/StatusBadge";
import { CheckCircleIcon, ClockIcon, CloseIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

const explanations: Record<string, string> = {
  PENDING_APPROVAL: "The restaurant is reviewing your request and will confirm it shortly.",
  CONFIRMED: "Your table is booked.",
  SEATED: "Enjoy your meal.",
  COMPLETED: "Thank you for dining with us.",
  CANCELLED: "This booking was cancelled.",
  DECLINED: "The restaurant could not accept this booking.",
  NO_SHOW: "This booking was marked as not attended.",
};

/** Customer-facing booking status: badge plus a one-line explanation. */
export function BookingStatus({ status, className }: { status: string; className?: string }) {
  const good = status === "CONFIRMED" || status === "SEATED" || status === "COMPLETED";
  const bad = status === "CANCELLED" || status === "DECLINED" || status === "NO_SHOW";
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <span className={cn("mt-0.5", good ? "text-success" : bad ? "text-error" : "text-warning")} aria-hidden="true">
        {good ? <CheckCircleIcon /> : bad ? <CloseIcon /> : <ClockIcon />}
      </span>
      <div className="flex flex-col gap-1">
        <StatusBadge kind="tableBooking" status={status} audience="customer" />
        <p className="text-body-sm text-ink-soft">{explanations[status] ?? ""}</p>
      </div>
    </div>
  );
}
