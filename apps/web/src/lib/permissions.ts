import type { ComponentType } from "react";
import {
  BuildingIcon,
  CalendarIcon,
  CardIcon,
  ChartIcon,
  GridIcon,
  ReceiptIcon,
  SettingsIcon, TagIcon,
  UsersIcon,
  UtensilsIcon,
  type IconProps,
} from "@/components/ui/icons";

/**
 * Permission codes seeded by the API (migration V9). The UI uses them only to hide what a role
 * cannot do; the server checks them again on every request.
 */
export type Permission =
  | "dashboard.view"
  | "orders.view" | "orders.accept" | "orders.reject" | "orders.prepare" | "orders.hand_over"
  | "orders.pause" | "orders.collect_payment"
  | "payments.view" | "payments.refund"
  | "menu.view" | "menu.manage" | "menu.toggle_availability"
  | "table_bookings.view" | "table_bookings.manage" | "tables.manage"
  | "party_hall.view" | "party_hall.manage" | "party_hall.record_payment"
  | "customers.view" | "customers.export"
  | "reports.view" | "coupons.manage" | "reviews.moderate"
  | "settings.view" | "settings.manage"
  | "staff.view" | "staff.manage"
  | "audit.view";

export type AdminNavItem = {
  key: string;
  label: string;
  href: string;
  icon: ComponentType<IconProps>;
  /** Shown only when the staff member has this permission. */
  permission: Permission;
};

/**
 * Admin sidebar and mobile drawer, in the order of the approved design (Admin – Overview). The
 * mobile drawer shows the same permitted list (Phase 9.5 Step 2: every section is responsive).
 * Menu, Customers, Reports and Settings open "coming soon" pages until those modules are built.
 */
export const ADMIN_NAV: AdminNavItem[] = [
  { key: "overview", label: "Overview", href: "/admin", icon: GridIcon, permission: "dashboard.view" },
  { key: "orders", label: "Orders", href: "/admin/orders", icon: ReceiptIcon, permission: "orders.view" },
  { key: "bookings", label: "Table bookings", href: "/admin/bookings", icon: CalendarIcon, permission: "table_bookings.view" },
  { key: "party-hall", label: "Party hall", href: "/admin/party-hall", icon: BuildingIcon, permission: "party_hall.view" },
  { key: "payments", label: "Payments", href: "/admin/payments", icon: CardIcon, permission: "payments.view" },
  { key: "menu", label: "Menu", href: "/admin/menu", icon: UtensilsIcon, permission: "menu.view" },
  { key: "coupons", label: "Coupons & offers", href: "/admin/coupons", icon: TagIcon, permission: "coupons.manage" },
  { key: "customers", label: "Customers", href: "/admin/customers", icon: UsersIcon, permission: "customers.view" },
  { key: "reports", label: "Reports", href: "/admin/reports", icon: ChartIcon, permission: "reports.view" },
  { key: "settings", label: "Settings", href: "/admin/settings", icon: SettingsIcon, permission: "settings.view" },
];

export function hasPermission(granted: readonly string[], required: Permission | readonly Permission[]): boolean {
  const list = typeof required === "string" ? [required] : required;
  return list.every((p) => granted.includes(p));
}

export function visibleAdminNav(granted: readonly string[]): AdminNavItem[] {
  return ADMIN_NAV.filter((item) => hasPermission(granted, item.permission));
}

/** Where a staff member lands after login: the first section they may open. */
export function adminHomeFor(granted: readonly string[]): string {
  return visibleAdminNav(granted)[0]?.href ?? "/unauthorized";
}

/** Longest-prefix match so /admin/orders/123 highlights "Orders", and /admin only "Overview". */
export function activeAdminKey(pathname: string): string | undefined {
  const match = ADMIN_NAV.filter((i) => (i.href === "/admin" ? pathname === "/admin" : pathname.startsWith(i.href)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match?.key;
}
