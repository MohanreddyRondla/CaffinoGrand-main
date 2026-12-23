"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { StaffProfile } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/permissions";

type StaffSessionValue = {
  staff: StaffProfile;
  can: (permission: Permission | readonly Permission[]) => boolean;
};

const StaffSessionContext = createContext<StaffSessionValue | null>(null);

export function StaffSessionProvider({ staff, children }: { staff: StaffProfile; children: ReactNode }) {
  const value = useMemo<StaffSessionValue>(
    () => ({ staff, can: (permission) => hasPermission(staff.permissions, permission) }),
    [staff],
  );
  return <StaffSessionContext.Provider value={value}>{children}</StaffSessionContext.Provider>;
}

export function useStaffSession(): StaffSessionValue {
  const value = useContext(StaffSessionContext);
  if (!value) throw new Error("useStaffSession must be used inside <StaffSessionProvider>");
  return value;
}

/**
 * Renders children only when the signed-in staff member has the permission, e.g.
 * <Can permission="orders.reject"><Button>Reject</Button></Can>. A convenience for the UI only;
 * the API enforces the same rule.
 */
export function Can({ permission, children, fallback = null }: { permission: Permission | readonly Permission[]; children: ReactNode; fallback?: ReactNode }) {
  const { can } = useStaffSession();
  return <>{can(permission) ? children : fallback}</>;
}
