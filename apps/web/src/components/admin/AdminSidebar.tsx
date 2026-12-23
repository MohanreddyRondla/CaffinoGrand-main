"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { activeAdminKey, type AdminNavItem } from "@/lib/permissions";

/**
 * One admin nav link: 40px (44 in the drawer), radius 8, icon 20, Inter 16/600; active = gold with charcoal text.
 * A 4px gold bar at the sidebar edge grows in beside the active link and shrinks away from the previous one
 * (200ms; instant with reduced motion). On hover the icon nudges 2px right (not with reduced motion).
 */
function NavLink({ item, active, onNavigate, tall }: { item: AdminNavItem; active: boolean; onNavigate?: () => void; tall?: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-md px-3 text-body leading-[1.2] font-semibold transition-colors duration-200",
        // Edge indicator: sits in the sidebar's 16px gutter (the drawer has a 24px one).
        "before:absolute before:inset-y-1.5 before:-left-4 before:w-1 before:rounded-r-full before:bg-brand-gold before:transition-transform before:duration-200 before:content-['']",
        tall ? "h-11" : "h-10",
        active ? "bg-brand-gold text-ink before:scale-y-100" : "text-white before:scale-y-0 hover:bg-white/10 active:bg-white/15",
      )}
    >
      <Icon size={20} className={cn("shrink-0 transition-transform duration-200", !active && "motion-safe:group-hover:translate-x-0.5")} />
      {item.label}
    </Link>
  );
}

/**
 * Admin sidebar (04 Organisms 4.12): 248px, deep green, centred logo, navigation. The staff member's
 * ADMIN label lives in the account menu (AdminHeader), so it is not repeated here.
 * `items` must already be filtered by the staff member's permissions (see visibleAdminNav), so a
 * Kitchen staff member only sees Orders.
 */
export function AdminSidebar({ items, className }: { items: AdminNavItem[]; className?: string }) {
  const pathname = usePathname();
  const active = activeAdminKey(pathname);
  return (
    <aside className={cn("flex w-(--admin-sidebar-width) shrink-0 flex-col gap-1 overflow-y-auto bg-brand-green-deep px-4 py-6", className)}>
      <Link href="/admin" aria-label="Caffino Grand admin home" className="flex justify-center rounded-md">
        <Image src="/brand/logo-horizontal.png" alt="Caffino Grand" width={98} height={56} priority />
      </Link>
      <nav aria-label="Admin" className="mt-4 pb-1">
        <ul className="flex flex-col gap-1.5">
          {items.map((item) => (
            <li key={item.key}>
              <NavLink item={item} active={item.key === active} />
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}

/**
 * Navigation list for the admin mobile drawer (4.14): every section the staff member may open,
 * the same permission-filtered list as the desktop sidebar.
 */
export function AdminMobileNavList({ items, onNavigate }: { items: AdminNavItem[]; onNavigate: () => void }) {
  const pathname = usePathname();
  const active = activeAdminKey(pathname);
  return (
    <nav aria-label="Admin" className="flex flex-col gap-2">
      <p className="eyebrow text-brand-gold">Admin</p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.key}>
            <NavLink item={item} active={item.key === active} onNavigate={onNavigate} tall />
          </li>
        ))}
      </ul>
    </nav>
  );
}
