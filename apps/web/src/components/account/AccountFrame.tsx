"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccountNav, AccountProvider, accountSection } from "@/components/account/AccountContext";
import { SessionGate } from "@/components/auth/SessionGate";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { PageHeader } from "@/components/layout/PageParts";
import { customerApi } from "@/lib/customer-api";

/**
 * Account area frame. Guests are sent to /login?next=<this page> and come back after logging in.
 *
 * - No website footer anywhere in the account area: the page ends after its content.
 * - Phones and tablets get the compact green app bar: "My Account" with a back arrow to the website on
 *   the account home, and the section name with a back arrow to the account home on a section page.
 * - The account home is a centred column (profile card, then the section cards). Section pages on
 *   large screens keep a vertical side navigation. There is no horizontal tab bar at any width.
 */
export function AccountFrame({ children }: { children: ReactNode }) {
  const section = accountSection(usePathname());
  return (
    <CustomerShell
      footer={false}
      mobile={section ? { kind: "appbar", title: section.label, backHref: "/account" } : { kind: "appbar", title: "My Account", backHref: "/" }}
    >
      <PageHeader
        title="My Account"
        breadcrumb={section
          ? [{ label: "Home", href: "/" }, { label: "My Account", href: "/account" }, { label: section.label }]
          : [{ label: "Home", href: "/" }, { label: "My Account" }]}
        className="hidden md:block"
      />
      <div className="container-page py-5 pb-10 md:py-8 lg:py-10">
        <SessionGate load={customerApi.profile} loginPath="/login">
          {(profile) => (
            <AccountProvider initial={profile}>
              {section ? (
                <div className="flex flex-col gap-4 lg:flex-row lg:gap-8">
                  <AccountNav />
                  <div className="flex min-w-0 flex-1 flex-col gap-6">{children}</div>
                </div>
              ) : (
                <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 md:gap-6">{children}</div>
              )}
            </AccountProvider>
          )}
        </SessionGate>
      </div>
    </CustomerShell>
  );
}
