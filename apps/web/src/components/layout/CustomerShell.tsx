import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CartSync } from "@/components/cart/CartSync";
import { AnnouncementBar } from "./AnnouncementBar";
import { CustomerFooter } from "./CustomerFooter";
import { CustomerHeader, MobileAppBar, type HeaderAccount } from "./CustomerHeader";
import { WhatsAppButton } from "./WhatsAppButton";

export type MobileChrome =
  | { kind: "header" }
  | { kind: "appbar"; title: string; backHref?: string; action?: ReactNode }
  | { kind: "none" };

/**
 * Customer page frame: skip link, announcement bar, sticky navigation, main content, footer and the
 * WhatsApp floating action.
 * Below 768px inner pages can use the design's 57px app bar (back arrow + title) instead of the
 * full header (mobile = { kind: "appbar", title }), or no chrome at all (item detail, whose photo
 * carries its own back and cart buttons).
 */
export function CustomerShell({ children, announcement = true, footer = true, cartCount, account, mobile = { kind: "header" } }: {
  children: ReactNode; announcement?: boolean; footer?: boolean | "compact"; cartCount?: number; account?: HeaderAccount; mobile?: MobileChrome;
}) {
  const desktopOnly = mobile.kind !== "header" ? "hidden md:block" : undefined;
  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      <a
        href="#main"
        className="sr-only z-(--z-overlay) rounded-md bg-brand-gold px-4 py-2 font-semibold text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {announcement ? <div className={desktopOnly}><AnnouncementBar /></div> : null}
      <CustomerHeader cartCount={cartCount} account={account} className={cn(desktopOnly)} />
      {mobile.kind === "appbar" ? <MobileAppBar title={mobile.title} backHref={mobile.backHref} action={mobile.action} /> : null}
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
      {footer ? <CustomerFooter compact={footer === "compact"} /> : null}
      <WhatsAppButton />
      <CartSync />
    </div>
  );
}
