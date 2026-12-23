"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CountBadge } from "@/components/ui/Badge";
import { ArrowLeftIcon, CartIcon, MenuIcon, SearchIcon, UserIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { useCustomerSession } from "@/hooks/useSiteData";
import { useCartCount } from "@/lib/cart";
import { CUSTOMER_NAV, isActivePath } from "@/lib/site";
import { CustomerNotificationBell } from "@/components/notifications/CustomerNotificationBell";
import { MobileMenuDrawer } from "./MobileNavigation";

export type HeaderAccount = { signedIn: boolean; name?: string | null };

// Display is set separately so responsive visibility (hidden md:inline-flex) cannot collide with it.
const iconLinkBox = "size-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus-visible:outline-brand-gold";
const iconLink = `inline-flex ${iconLinkBox}`;

/**
 * Customer navigation bar (04 Organisms 4.2–4.4).
 * Desktop (≥1024): 88px, logo, six links (active = gold with a 24×2 gold bar), search, Login, cart.
 * Tablet (768–1023): 84px, logo + search, account, cart and menu icons.
 * Mobile (<768): 80px, logo + cart and menu icons; the menu opens the drawer.
 */
type HeaderProps = { cartCount?: number; account?: HeaderAccount; className?: string };

export function CustomerHeader(props: HeaderProps) {
  // The URL is request data on dynamic routes (e.g. /menu/item/[slug]). The header is prerendered
  // without it (identical markup, no active link) and the URL-aware version streams in.
  return (
    <Suspense fallback={<HeaderView {...props} pathname={null} />}>
      <HeaderWithPath {...props} />
    </Suspense>
  );
}

function HeaderWithPath(props: HeaderProps) {
  return <HeaderView {...props} pathname={usePathname()} />;
}

function HeaderView({ cartCount: cartCountProp, account: accountProp, className, pathname }: HeaderProps & { pathname: string | null }) {
  const storedCount = useCartCount();
  const cartCount = cartCountProp ?? storedCount;
  const [menuOpen, setMenuOpen] = useState(false);
  // A shadow (and a touch of translucency) appears once the page has scrolled 8px, so the bar lifts off the content.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled((was) => { const now = window.scrollY > 8; return was === now ? was : now; });
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const session = useCustomerSession();
  const account: HeaderAccount = accountProp ?? { signedIn: session.status === "signed-in", name: session.name };
  const signedIn = account.signedIn;
  const accountLabel = signedIn ? account.name || "My account" : "Login";
  const accountHref = signedIn ? "/account" : pathname ? `/login?next=${encodeURIComponent(pathname)}` : "/login";

  const cart = (
    <Link href="/cart" className={cn(iconLink, "relative")} aria-label={`Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}>
      <CartIcon size={24} />
      <CountBadge count={cartCount} label="items" className="absolute -top-0.5 left-6" />
    </Link>
  );

  return (
    <header data-scrolled={scrolled || undefined} className={cn("sticky top-0 z-(--z-header) bg-brand-green-deep transition-[box-shadow,background-color] duration-[250ms] ease-(--ease-smooth) data-scrolled:bg-brand-green-deep/85 data-scrolled:shadow-lg data-scrolled:backdrop-blur-md", className)}>
      <div className="container-page flex h-20 items-center justify-between gap-6 md:h-[84px] lg:h-[88px]">
        <Link href="/" aria-label="Caffino Grand home" className="shrink-0 rounded-md focus-visible:outline-brand-gold">
          <Image src="/brand/logo-horizontal.png" alt="Caffino Grand" width={98} height={56} priority />
        </Link>

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-8">
            {CUSTOMER_NAV.map((item) => {
              const active = pathname !== null && isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex flex-col items-center gap-1.5 py-1 text-body whitespace-nowrap transition-colors focus-visible:outline-brand-gold",
                      active ? "text-brand-gold" : "text-white hover:text-brand-gold",
                    )}
                  >
                    {item.label}
                    {/* The bar grows from the left on hover and stays for the current page. */}
                    <span aria-hidden="true" className={cn("h-0.5 w-6 origin-left rounded-full transition-[scale,background-color] duration-300 ease-(--ease-smooth)", active ? "scale-x-100 bg-brand-gold" : "scale-x-0 bg-brand-gold/60 group-hover:scale-x-100")} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center gap-2 md:gap-3 lg:gap-5">
          <Link href="/menu?search=1" aria-label="Search the menu" className={cn(iconLinkBox, "hidden md:inline-flex")}>
            <SearchIcon size={22} />
          </Link>
          <Link
            href={accountHref}
            aria-label={signedIn ? `${accountLabel}, my account` : "Login"}
            className="hidden items-center gap-2 rounded-full px-1 text-body text-white hover:text-brand-gold focus-visible:outline-brand-gold md:inline-flex"
          >
            <UserIcon size={20} />
            <span className="hidden max-w-32 truncate xl:inline">{accountLabel}</span>
          </Link>
          {/* Signed-in customers only: the bell, with its unread count, on every screen size. */}
          {signedIn ? <CustomerNotificationBell /> : null}
          {cart}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className={cn(iconLink, "lg:hidden")}
          >
            <MenuIcon size={24} />
          </button>
        </div>
      </div>
      <MobileMenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} account={account} pathname={pathname} />
    </header>
  );
}

/**
 * Mobile app bar for inner pages (4.4): 57px deep green, back arrow, title (Inter 22/600), optional
 * trailing action. Shown below 768px; the full header is used above that.
 */
/** Cart link with item count for the mobile app bar (menu pages: the full header is hidden below 768px). */
export function AppBarCartLink() {
  const count = useCartCount();
  return (
    <Link href="/cart" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`} className="relative -mr-2 inline-flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:bg-white/15">
      <CartIcon size={24} />
      <CountBadge count={count} label="items" className="absolute top-0.5 right-0.5" />
    </Link>
  );
}

export function MobileAppBar({ title, backHref = "/", action }: { title: string; backHref?: string; action?: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-(--z-header) flex h-appbar items-center gap-3 bg-brand-green-deep px-4 text-white md:hidden">
      <Link href={backHref} aria-label="Back" className="-ml-2 inline-flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 active:bg-white/15">
        <ArrowLeftIcon size={22} />
      </Link>
      <h1 className="flex-1 truncate text-h4 font-semibold">{title}</h1>
      {action}
    </div>
  );
}
