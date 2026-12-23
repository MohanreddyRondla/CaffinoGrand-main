import { Suspense, type ReactNode } from "react";
import { AdminFrame, AdminShellSkeleton } from "@/components/admin/AdminFrame";

/**
 * Persistent admin frame: the sidebar and top bar stay mounted while staff move between sections.
 * The staff login page is rendered without the frame (AdminFrame checks the path).
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}
