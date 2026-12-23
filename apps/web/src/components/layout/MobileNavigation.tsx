"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { CakeIcon, HomeIcon, InfoIcon, PhoneIcon, TableIcon, UtensilsIcon, type IconProps } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { CUSTOMER_NAV, isActivePath } from "@/lib/site";
import type { HeaderAccount } from "./CustomerHeader";

const icons: Record<string, (p: IconProps) => React.ReactElement> = {
  "/": HomeIcon,
  "/menu": UtensilsIcon,
  "/book-a-table": TableIcon,
  "/party-hall": CakeIcon,
  "/about": InfoIcon,
  "/contact": PhoneIcon,
};

/**
 * Mobile menu drawer (04 Organisms 4.5): 300px, deep green, logo + close, six links with gold icons
 * (Inter 18), then "Login with OTP" (outline on dark) and "Order Food" (gold) at the bottom.
 * Built on the native <dialog>: focus is trapped, Esc closes, the page behind is inert. It closes
 * automatically when the route changes.
 */
/** `pathname` comes from the header (null while it is still streaming in on dynamic routes). */
export function MobileMenuDrawer({ open, onClose, account, pathname }: { open: boolean; onClose: () => void; account?: HeaderAccount; pathname: string | null }) {
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (pathname !== lastPath.current) {
      lastPath.current = pathname;
      onClose();
    }
  }, [pathname, onClose]);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Menu"
      hideTitle
      width={300}
      className="bg-brand-green-deep text-white"
      headerStart={<Image src="/brand/logo-horizontal.png" alt="Caffino Grand" width={98} height={56} />}
      footer={null}
    >
      <nav id="mobile-menu" aria-label="Mobile" className="flex h-full flex-col">
        <ul className="flex flex-col gap-1">
          {CUSTOMER_NAV.map((item) => {
            const Icon = icons[item.href] ?? HomeIcon;
            const active = pathname !== null && isActivePath(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={onClose}
                  className={cn(
                    "flex h-[57px] items-center gap-3 rounded-md px-2 text-body-lg transition-colors focus-visible:outline-brand-gold",
                    active ? "bg-white/10 text-brand-gold" : "text-white hover:bg-white/5 active:bg-white/10",
                  )}
                >
                  <Icon size={20} className="text-brand-gold" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-auto flex flex-col gap-2 pt-6">
          {account?.signedIn ? (
            <ButtonLink href="/account" variant="outline-light" fullWidth arrow onClick={onClose}>My account</ButtonLink>
          ) : (
            <ButtonLink href={pathname ? `/login?next=${encodeURIComponent(pathname)}` : "/login"} variant="outline-light" fullWidth arrow onClick={onClose}>
              Login with OTP
            </ButtonLink>
          )}
          <ButtonLink href="/menu" fullWidth arrow onClick={onClose}>Order Food</ButtonLink>
        </div>
      </nav>
    </Drawer>
  );
}
