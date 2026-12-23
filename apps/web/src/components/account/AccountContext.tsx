"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { CustomerProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";

type AccountValue = { profile: CustomerProfile; setProfile: (p: CustomerProfile) => void };

const AccountContext = createContext<AccountValue | null>(null);

export function AccountProvider({ initial, children }: { initial: CustomerProfile; children: ReactNode }) {
  const [profile, setProfile] = useState(initial);
  return <AccountContext.Provider value={{ profile, setProfile }}>{children}</AccountContext.Provider>;
}

/** The logged-in customer's profile, loaded once by the account layout. */
export function useAccount(): AccountValue {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used inside the account layout");
  return value;
}

export const ACCOUNT_NAV = [
  { href: "/account", label: "Overview" },
  { href: "/account/profile", label: "Profile" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/bookings", label: "Bookings" },
  { href: "/account/notifications", label: "Notifications" },
  { href: "/account/settings", label: "Settings" },
] as const;

/** The section a path belongs to, e.g. "/account/orders" → Orders; undefined on the account home. */
export function accountSection(pathname: string) {
  return ACCOUNT_NAV.find((i) => i.href !== "/account" && pathname.startsWith(i.href));
}

/**
 * Vertical account navigation, shown beside the section pages on large screens only. There is no
 * horizontal tab bar: on phones and tablets the account home lists the sections as cards and each
 * section page has a back arrow to it.
 */
export function AccountNav() {
  const pathname = usePathname();
  const active = (href: string) => (href === "/account" ? pathname === "/account" : pathname.startsWith(href));
  return (
    <nav aria-label="Account" className="hidden w-60 shrink-0 self-start rounded-xl border border-line bg-white px-3 py-4 shadow-sm lg:block">
      <p className="eyebrow px-3 pb-2 text-muted">My account</p>
      <ul className="flex flex-col gap-1">
        {ACCOUNT_NAV.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={active(i.href) ? "page" : undefined}
              className={cn("block rounded-md px-3 py-2.5 text-body", active(i.href) ? "bg-brand-green-soft font-semibold text-brand-green" : "text-ink hover:bg-cream active:bg-line")}
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Card wrapper used by every account page. */
export function AccountCard({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-sm md:p-6", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h4 font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
