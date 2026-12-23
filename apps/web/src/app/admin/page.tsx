"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { EmptyState } from "@/components/ui/Feedback";
import { ButtonLink } from "@/components/ui/Button";
import { CalendarIcon, ReceiptIcon } from "@/components/ui/icons";
import { hasPermission, visibleAdminNav } from "@/lib/permissions";
import { formatDate } from "@/lib/format";
import { DashboardView } from "./DashboardView";

/**
 * Admin home. For staff with the overview permission it shows today's real figures and short lists
 * (DashboardView, connected in Phase 10). Staff without it (e.g. Kitchen staff) are pointed to
 * their area, as before.
 */
export default function AdminHomePage() {
  return (
    <AdminPage
      title="Overview"
      meta={() => (
        <span className="inline-flex items-center gap-1.5">
          <CalendarIcon size={14} className="shrink-0 text-brand-green" />
          Today, {formatDate(new Date(), "long")}
        </span>
      )}
    >
      {(staff) => {
        if (!hasPermission(staff.permissions, "dashboard.view")) {
          const first = visibleAdminNav(staff.permissions)[0];
          return (
            <EmptyState
              headingLevel={2}
              icon={<ReceiptIcon />}
              title={`Hello, ${staff.displayName}`}
              description="Your account is set up for the orders board."
              action={first ? <ButtonLink href={first.href} arrow>Open {first.label.toLowerCase()}</ButtonLink> : null}
            />
          );
        }
        return <DashboardView staff={staff} />;
      }}
    </AdminPage>
  );
}
