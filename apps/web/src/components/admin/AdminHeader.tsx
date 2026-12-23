"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { ChevronDownIcon, LogoutIcon, MenuIcon } from "@/components/ui/icons";
import { staffAuth } from "@/lib/auth";
import { NotificationBell } from "./Notifications";
import { useStaffSession } from "./StaffSession";

const ROLE_NAMES: Record<string, string> = { OWNER: "Owner", MANAGER: "Manager", KITCHEN_STAFF: "Kitchen staff" };

/** The "ADMIN" overline under the staff member's name (moved here from the sidebar logo). */
const ADMIN_LABEL = "Admin";

export type StoreStatus = "accepting" | "paused" | null;

/*
 * The design's notification bell (Phase 10): it shows the staff member's unread count and opens their
 * stored notifications. It was left out until notifications existed, because a control that does
 * nothing is worse than none.
 */

/**
 * Admin top bar (04 Organisms 4.13): 84px white bar with a bottom divider; page title (Inter 28/600:
 * admin headings use Inter, see docs/design/DESIGN-FOUNDATION.md) and meta line, optional search,
 * store status badge and the user menu.
 */
export function AdminHeader({ title, meta, search, storeStatus = null, status, actions }: {
  title: ReactNode; meta?: ReactNode; search?: ReactNode; storeStatus?: StoreStatus; status?: ReactNode; actions?: ReactNode;
}) {
  return (
    <header className="hidden h-topbar shrink-0 items-center gap-4 border-b border-line bg-white px-8 lg:flex">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-h3 font-semibold text-ink">{title}</h1>
        {meta ? <p className="truncate text-caption text-muted">{meta}</p> : null}
      </div>
      {search ? <div className="w-[280px]">{search}</div> : null}
      {actions}
      {status ?? <StoreStatusBadge status={storeStatus} />}
      <NotificationBell />
      <UserMenu />
    </header>
  );
}

export function StoreStatusBadge({ status }: { status: StoreStatus }) {
  if (status === "accepting") return <Badge tone="success">Accepting orders</Badge>;
  if (status === "paused") return <Badge tone="error">Orders paused</Badge>;
  return null;
}

function initialsOf(name: string) {
  return name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}

function roleNames(roles: readonly string[]) {
  return roles.map((r) => ROLE_NAMES[r] ?? r).join(", ");
}

/** Log out with confirmation (shared by the desktop user menu and the mobile drawer). */
function useLogout() {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await staffAuth.logout();
    } catch {
      // Session already gone: continue to the login page.
    }
    router.replace("/admin/login");
    router.refresh();
  }

  const dialog = (
    <ConfirmDialog
      open={confirm}
      title="Log out?"
      description="You will need your email and password to sign in again."
      confirmLabel="Log out"
      busy={busy}
      onConfirm={() => void logout()}
      onCancel={() => setConfirm(false)}
    />
  );
  return { ask: () => setConfirm(true), dialog };
}

/** Avatar + name with a menu (Log out with confirmation). The menu itself is not in the design. */
export function UserMenu() {
  const { staff } = useStaffSession();
  const router = useRouter();
  const { ask, dialog } = useLogout();

  return (
    <>
      <Dropdown
        // The name contains everything the button shows (the staff name and the "Admin" line): WCAG 2.5.3.
        label={`Account menu for ${staff.displayName}, ${ADMIN_LABEL}`}
        triggerClassName="group grid min-h-11 grid-cols-[auto_minmax(0,auto)_auto] grid-rows-[auto_auto] items-center gap-x-2 rounded-full py-1 pr-2 pl-1 transition-colors hover:bg-cream aria-expanded:bg-cream"
        trigger={
          <>
            <span aria-hidden="true" data-initials={initialsOf(staff.displayName)}
              className="row-span-2 inline-flex size-8 items-center justify-center rounded-full bg-brand-green-soft text-caption font-semibold text-brand-green-deep ring-2 ring-transparent transition-shadow group-hover:ring-brand-green/25 before:content-[attr(data-initials)]" />
            <span className="col-start-2 row-start-1 hidden max-w-40 truncate text-body font-semibold text-ink lg:block">{staff.displayName}</span>
            {/* A real space between the name and the "Admin" line, so the visible text reads "<name> Admin" (WCAG 2.5.3). */}
            {" "}
            <ChevronDownIcon size={16} className="col-start-3 row-start-1 text-ink-soft transition-transform duration-200 group-aria-expanded:rotate-180" />
            <span className="col-start-2 row-start-2 hidden justify-self-end text-caption font-semibold tracking-[2px] text-muted uppercase lg:block">{ADMIN_LABEL}</span>
          </>
        }
        items={[
          {
            key: "who",
            label: <span className="flex flex-col"><span className="font-semibold">{staff.displayName}</span><span className="text-caption text-muted">{roleNames(staff.roles)}</span></span>,
            onSelect: () => router.push("/admin"),
          },
          { key: "logout", label: "Log out", icon: <LogoutIcon size={18} />, tone: "danger", onSelect: ask },
        ]}
      />
      {dialog}
    </>
  );
}

/** Signed-in staff member and Log out, at the bottom of the admin mobile drawer. */
export function AdminDrawerAccount() {
  const { staff } = useStaffSession();
  const { ask, dialog } = useLogout();
  return (
    <div className="mt-auto flex flex-col gap-3 border-t border-white/15 pt-4">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-gold text-label font-semibold text-ink">
          {initialsOf(staff.displayName)}
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-body font-semibold text-white">{staff.displayName}</span>
          <span className="truncate text-caption text-white/85">{roleNames(staff.roles)}</span>
        </div>
      </div>
      <Button variant="outline-light" fullWidth iconLeft={<LogoutIcon size={18} />} onClick={ask}>
        Log out
      </Button>
      {dialog}
    </div>
  );
}

/** Admin mobile app bar (4.14): 57px deep green, menu button and title. */
export function AdminMobileBar({ title, onOpenMenu, menuOpen = false }: { title: ReactNode; onOpenMenu: () => void; menuOpen?: boolean }) {
  return (
    <div className="sticky top-0 z-(--z-header) flex h-appbar items-center gap-3 bg-brand-green-deep px-4 text-white lg:hidden">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open admin menu"
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        aria-controls="admin-mobile-menu"
        className="-ml-2 inline-flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:bg-white/15"
      >
        <MenuIcon size={24} />
      </button>
      <h1 className="flex-1 truncate text-h4 font-semibold">{title}</h1>
      <span className="-mr-2"><NotificationBell tone="dark" /></span>
    </div>
  );
}
