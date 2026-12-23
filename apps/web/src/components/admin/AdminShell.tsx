"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { Drawer } from "@/components/ui/Modal";
import type { StaffProfile } from "@/lib/auth";
import { visibleAdminNav } from "@/lib/permissions";
import { AdminDrawerAccount, AdminHeader, AdminMobileBar, type StoreStatus } from "./AdminHeader";
import { AdminMobileNavList, AdminSidebar } from "./AdminSidebar";
import { StaffNotificationsProvider } from "./Notifications";
import { StaffSessionProvider } from "./StaffSession";

/**
 * Admin dashboard frame. Desktop (≥1024): sticky 248px sidebar + 84px top bar + content (padding
 * 32, max width --admin-content-max). Below 1024: 57px deep-green app bar with a 300px drawer that
 * lists every section the staff member may open (the same permission-filtered list as the sidebar).
 * Navigation is filtered by permissions only for convenience; the API checks every request.
 *
 * Normally mounted once by the admin layout (AdminFrame) with title/meta/status slots that each page
 * fills; it can also be rendered directly with plain values (previews, tests).
 */
export function AdminShell({ staff, title, mobileTitle, meta, search, storeStatus, status, actions, children }: {
  staff: StaffProfile;
  title: ReactNode;
  /** Mobile app bar title; defaults to `title`. */
  mobileTitle?: ReactNode;
  meta?: ReactNode;
  search?: ReactNode;
  storeStatus?: StoreStatus;
  /** Replaces the store status badge (used by the persistent frame). */
  status?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // The drawer belongs to the page it was opened on, so it closes by itself on any route change
  // (link tap, back button).
  const [openOn, setOpenOn] = useState<string | null>(null);
  const menuOpen = openOn !== null && openOn === pathname;
  const close = useCallback(() => setOpenOn(null), []);
  const nav = visibleAdminNav(staff.permissions);

  return (
    <StaffSessionProvider staff={staff}>
      <StaffNotificationsProvider>
      <a
        href="#main"
        className="sr-only z-(--z-overlay) rounded-md bg-white px-4 py-3 text-body font-semibold text-ink shadow-md focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh bg-warm-white">
        <AdminSidebar items={nav} className="sticky top-0 hidden h-dvh lg:flex" />
        <div className="flex min-w-0 flex-1 flex-col">
          <AdminMobileBar title={mobileTitle ?? title} onOpenMenu={() => setOpenOn(pathname)} menuOpen={menuOpen} />
          <AdminHeader title={title} meta={meta} search={search} storeStatus={storeStatus} status={status} actions={actions} />
          <main id="main" tabIndex={-1} className="flex-1 px-4 py-4 focus:outline-none lg:px-8 lg:py-6">
            <div className="mx-auto w-full max-w-(--admin-content-max)">{children}</div>
          </main>
        </div>
      </div>
      <Drawer
        open={menuOpen}
        onClose={close}
        title="Admin menu"
        hideTitle
        side="left"
        width={300}
        className="bg-brand-green-deep text-white"
        headerStart={<Image src="/brand/logo-horizontal.png" alt="Caffino Grand" width={98} height={56} />}
      >
        <div id="admin-mobile-menu" className="flex h-full flex-col gap-6">
          <AdminMobileNavList items={nav} onNavigate={close} />
          <AdminDrawerAccount />
        </div>
      </Drawer>
      </StaffNotificationsProvider>
    </StaffSessionProvider>
  );
}
