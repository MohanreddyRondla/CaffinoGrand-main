"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useAccount } from "@/components/account/AccountContext";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { BellIcon, CalendarIcon, ChevronRightIcon, MapPinIcon, ReceiptIcon, SettingsIcon, UserIcon } from "@/components/ui/icons";
import { formatDate, formatIndianPhone } from "@/lib/format";

const LINKS = [
  { href: "/account/addresses", label: "My Addresses", text: "Manage saved addresses.", icon: MapPinIcon },
  { href: "/account/orders", label: "My Orders", text: "View pickup orders and order history.", icon: ReceiptIcon },
  { href: "/account/bookings", label: "My Bookings", text: "Manage table bookings and party hall enquiries.", icon: CalendarIcon },
  { href: "/account/notifications", label: "Notifications", text: "Updates about your orders, bookings and enquiries.", icon: BellIcon },
  { href: "/account/settings", label: "Settings", text: "Manage account preferences and notifications.", icon: SettingsIcon },
];

/** Up to two initials from the customer's own name; nothing is made up when there is no name. */
function initialsOf(name: string | null) {
  return (name ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

const stagger = (n: number) => ({ "--stagger": n }) as CSSProperties;

/**
 * Account home: the customer's profile first, then one card per account section.
 * Entrance animations use the shared rise-in / stagger utilities, which are off under reduced motion.
 */
export default function AccountOverviewPage() {
  const { profile } = useAccount();
  const initials = initialsOf(profile.fullName);
  return (
    <>
      <section aria-labelledby="my-profile-title" className="animate-rise-in overflow-hidden rounded-2xl border border-line bg-white shadow-md">
        <div aria-hidden="true" className="h-1.5 bg-linear-to-r from-brand-green-deep via-brand-green to-brand-gold" />
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-6 md:p-7">
          <span aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-full bg-brand-green-deep text-h4 font-semibold text-brand-gold ring-4 ring-brand-green-soft md:size-20">
            {initials || <UserIcon size={30} />}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 id="my-profile-title" className="eyebrow text-brand-green">My Profile</h2>
              <p className="text-h3 font-semibold break-words text-ink">{profile.fullName || "Add your name"}</p>
            </div>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-body-sm">
              <dt className="text-ink-soft">Mobile</dt>
              <dd className="font-medium text-ink">{formatIndianPhone(profile.phone)}</dd>
              {profile.email ? (<><dt className="text-ink-soft">Email</dt><dd className="font-medium break-all text-ink">{profile.email}</dd></>) : null}
              <dt className="text-ink-soft">Member since</dt>
              <dd className="font-medium text-ink">{formatDate(profile.memberSince)}</dd>
            </dl>
          </div>
          <Link
            href="/account/profile"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 self-stretch rounded-full bg-brand-gold px-5 text-label font-semibold text-ink shadow-sm transition-[background-color,box-shadow,scale] hover:shadow-md active:scale-[0.98] sm:self-center"
          >
            Edit Profile
            <ChevronRightIcon size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <nav aria-label="Account sections">
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          {LINKS.map(({ href, label, text, icon: Icon }, i) => (
            <li key={href} className="animate-rise-in stagger" style={stagger(i + 1)}>
              <Link
                href={href}
                className="group flex h-full min-h-20 items-center gap-4 rounded-xl border border-line bg-white p-4 shadow-sm hover-lift hover:border-brand-green/40 hover:shadow-md active:scale-[0.99] active:bg-cream md:p-5"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-green-soft text-brand-green transition-colors duration-200 group-hover:bg-brand-green group-hover:text-white">
                  <Icon size={22} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-body font-semibold text-ink">{label}</span>
                  <span className="text-body-sm text-ink-soft">{text}</span>
                </span>
                <ChevronRightIcon size={20} aria-hidden="true" className="shrink-0 text-muted transition-[color,translate] duration-200 group-hover:translate-x-0.5 group-hover:text-brand-green" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="animate-rise-in stagger flex justify-center pt-1" style={stagger(5)}>
        <LogoutButton audience="customer" />
      </div>
    </>
  );
}
