"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { StaffProfile } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/permissions";
import { StoreStatusBadge, type StoreStatus } from "./AdminHeader";
import { useAdminFrame } from "./AdminFrame";

/**
 * One admin page inside the persistent admin frame (app/admin/layout.tsx). The frame has already
 * loaded the staff session; this checks the page's own permission (`requires`) and puts the
 * page's title, meta line and store status into the shell's top bar and mobile app bar.
 * Without `requires` → /unauthorized, as before (the API would refuse the data anyway).
 */
export function AdminPage({ title, meta, requires, storeStatus, children }: {
  title: string;
  /** A function is evaluated in the browser after the session loads (e.g. today's date). */
  meta?: ReactNode | (() => ReactNode);
  requires?: Permission | readonly Permission[];
  storeStatus?: StoreStatus;
  children: (staff: StaffProfile) => ReactNode;
}) {
  const frame = useAdminFrame();
  const router = useRouter();
  const allowed = !!frame && (!requires || hasPermission(frame.staff.permissions, requires));

  useEffect(() => {
    if (frame && !allowed) router.replace("/unauthorized");
  }, [frame, allowed, router]);

  if (!frame) {
    throw new Error("AdminPage must be rendered inside the admin layout (app/admin/layout.tsx)");
  }
  if (!allowed) return null;

  const { slots, staff } = frame;
  const metaNode = typeof meta === "function" ? meta() : meta;
  return (
    <>
      {slots.title ? createPortal(title, slots.title) : null}
      {slots.mobileTitle ? createPortal(title, slots.mobileTitle) : null}
      {slots.meta && metaNode ? createPortal(metaNode, slots.meta) : null}
      {slots.status && storeStatus ? createPortal(<StoreStatusBadge status={storeStatus} />, slots.status) : null}
      {children(staff)}
    </>
  );
}
