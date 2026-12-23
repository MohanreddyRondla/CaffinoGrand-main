import { statusInfo, type StatusKind } from "@/lib/status";
import { Badge } from "./Badge";

/** Badge for an API status value, e.g. <StatusBadge kind="order" status="PREPARING" />. */
export function StatusBadge({ kind, status, audience = "admin", className }: { kind: StatusKind; status: string; audience?: "admin" | "customer"; className?: string }) {
  const info = statusInfo(kind, status, audience);
  return <Badge tone={info.tone} className={className}>{info.label}</Badge>;
}
