"use client";

import type { ComponentType } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { IconProps } from "@/components/ui/icons";
import { visibleAdminNav } from "@/lib/permissions";
import { useStaffSession } from "./StaffSession";

/**
 * Placeholder for an admin section that is in the navigation but not built yet (Menu, Customers,
 * Reports, Settings). It names the section, says plainly that it is not available yet, and offers a
 * way back. It shows no figures, records or settings: nothing is invented.
 */
export function ComingSoon({ section, icon: Icon, description }: {
  section: string;
  icon: ComponentType<IconProps>;
  /** One sentence about what the section will be for. */
  description: string;
}) {
  const { staff } = useStaffSession();
  // A way back to a working section: the first permitted one that is not a placeholder.
  const home = visibleAdminNav(staff.permissions).find((i) => ["overview", "orders", "bookings", "party-hall", "payments"].includes(i.key));
  return (
    <Card padding="lg" className="mx-auto flex max-w-2xl flex-col items-center gap-4 px-6 py-12 text-center md:py-16">
      <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-brand-green-soft text-brand-green">
        <Icon size={28} />
      </span>
      <p className="eyebrow text-muted">Coming soon</p>
      <h2 className="text-h3 font-semibold text-ink">{section} is not available yet</h2>
      <p className="max-w-md text-body text-ink-soft">{description}</p>
      <p className="max-w-md text-body-sm text-muted">This section will appear here once it has been built. Nothing has been set up or changed.</p>
      {home ? (
        <ButtonLink href={home.href} variant="outline" className="mt-2">
          Back to {home.label.toLowerCase()}
        </ButtonLink>
      ) : null}
    </Card>
  );
}
