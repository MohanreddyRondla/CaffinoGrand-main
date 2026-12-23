"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CountBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { BellIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { useNotificationPolling, useNotificationState, type NotificationFilter } from "@/lib/customer-notifications";
import { NotificationItem, NotificationSkeleton, useNotificationList } from "./NotificationParts";

/** How many notifications the panel shows; the rest are on the Notifications page. */
const PANEL_SIZE = 6;

/**
 * Notification bell for a signed-in customer (website header, every screen size).
 *
 * The badge shows the unread count and updates without a page refresh; the bell gives a short ring when
 * something new arrives. Pressing it opens the panel: unread count, "Mark all as read", All / Unread, the
 * latest notifications (each opens its order, booking or enquiry, and can be cleared), and a link to the
 * full list. The panel closes on Escape, on a click outside it, and when the page changes.
 */
export function CustomerNotificationBell({ className }: { className?: string }) {
  useNotificationPolling(true);
  const { unread, arrivals } = useNotificationState();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("ALL");
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const pathname = usePathname();
  const list = useNotificationList(filter, PANEL_SIZE, open);
  // Phones: the sheet opens just below the header, wherever the header ends (it is taller on the homepage).
  const [sheetTop, setSheetTop] = useState(84);
  const toggle = () => {
    const header = button.current?.closest("header");
    if (header) setSheetTop(Math.round(header.getBoundingClientRect().bottom) + 8);
    setOpen((o) => !o);
  };

  // Closing: another page, Escape (focus returns to the bell), a press outside.
  useEffect(() => { const t = window.setTimeout(() => setOpen(false), 0); return () => window.clearTimeout(t); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    const onPress = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPress); };
  }, [open]);

  return (
    <div ref={box} className={cn("relative", className)}>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Notifications, ${unread} unread`}
        className="relative inline-flex size-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus-visible:outline-brand-gold"
      >
        {/* `key` restarts the ring each time something new arrives; it never plays on the first load. */}
        <span key={arrivals} className={cn("inline-flex", arrivals > 0 && "bell-ring")}><BellIcon size={22} /></span>
        <CountBadge count={unread} label="unread notifications" className="absolute -top-0.5 left-6" />
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          // Phones: a sheet across the screen under the header. From 640px: a panel under the bell.
          style={{ "--sheet-top": `${sheetTop}px` } as React.CSSProperties}
          className="motion-safe:animate-menu-in fixed inset-x-3 top-(--sheet-top) z-(--z-drawer) flex max-h-[min(calc(100dvh-var(--sheet-top)-16px),560px)] flex-col overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-3 sm:w-[400px]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-h4 font-semibold text-ink">Notifications</h2>
              <span className="text-caption text-muted" aria-live="polite">{unread === 0 ? "All read" : `${unread} unread`}</span>
            </div>
            <button type="button" disabled={unread === 0} onClick={() => void list.markAllRead()}
              className="rounded-sm text-label font-semibold text-brand-green hover:underline disabled:cursor-not-allowed disabled:text-grey disabled:no-underline">
              Mark all as read
            </button>
          </div>
          <div role="group" aria-label="Show" className="flex gap-2 px-4 pt-3">
            {(["ALL", "UNREAD"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={cn("inline-flex h-9 items-center rounded-full px-4 text-label font-semibold transition-colors duration-200",
                  filter === f ? "bg-brand-green text-white" : "bg-cream text-ink-soft hover:bg-brand-green-soft hover:text-ink")}>
                {f === "ALL" ? "All" : "Unread"}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-3">
            {list.loading ? <NotificationSkeleton dense /> : list.error ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <p className="text-body-sm text-ink-soft">{list.error}</p>
                <Button size="sm" variant="outline" onClick={() => void list.reload()}>Try again</Button>
              </div>
            ) : list.items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-brand-green-soft text-brand-green"><BellIcon size={22} /></span>
                <p className="text-body-sm font-semibold text-ink">{filter === "UNREAD" ? "You're all caught up" : "No notifications yet"}</p>
                <p className="text-caption text-muted">{filter === "UNREAD" ? "There is nothing unread." : "Updates about your orders, bookings and enquiries will appear here."}</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {list.items.map((n) => (
                  <NotificationItem key={n.id} n={n} dense removing={list.removing === n.id} onRemove={(x) => void list.remove(x)}
                    onOpen={(x) => { void list.markRead(x); if (x.link) setOpen(false); }} />
                ))}
              </ul>
            )}
          </div>
          <div className="border-t border-line px-4 py-3">
            <Link href="/account/notifications" onClick={() => setOpen(false)}
              className="flex min-h-10 items-center justify-center rounded-lg text-label font-semibold text-brand-green hover:bg-brand-green-soft">
              View all notifications{list.total > list.items.length ? ` (${list.total})` : ""}
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
