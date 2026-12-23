"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CakeIcon, CalendarIcon, CloseIcon, ReceiptIcon, TagIcon, type IconProps } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  customerNotificationApi, notificationStore, relativeTime, useNotificationState,
  type CustomerNotification, type CustomerTopic, type NotificationFilter,
} from "@/lib/customer-notifications";

const TOPIC_ICON: Record<CustomerTopic, { Icon: (p: IconProps) => React.ReactElement; label: string; tone: string }> = {
  ORDERS: { Icon: ReceiptIcon, label: "Order update", tone: "bg-brand-green-soft text-brand-green" },
  TABLE_BOOKINGS: { Icon: CalendarIcon, label: "Table booking update", tone: "bg-brand-gold-soft text-brand-gold-ink" },
  PARTY_HALL: { Icon: CakeIcon, label: "Party hall update", tone: "bg-brand-gold-soft text-brand-gold-ink" },
  OFFERS: { Icon: TagIcon, label: "Offer or announcement", tone: "bg-cream text-ink-soft" },
};

/**
 * One notification: an icon for its kind, title, text and time, an unread marker, and a "clear" button.
 * When it has somewhere to go, the whole card is the link (the clear button stays separate, above it).
 */
export function NotificationItem({ n, onOpen, onRemove, removing, dense = false }: {
  n: CustomerNotification;
  /** The customer opened it: mark it read. Navigation is the link's own. */
  onOpen: (n: CustomerNotification) => void;
  onRemove: (n: CustomerNotification) => void;
  removing?: boolean;
  /** Tighter layout for the header panel. */
  dense?: boolean;
}) {
  const { Icon, label, tone } = TOPIC_ICON[n.topic] ?? TOPIC_ICON.ORDERS;
  const unread = !n.readAt;
  const title = <span className={cn("text-body-sm text-ink", unread ? "font-semibold" : "font-medium")}>{n.title}</span>;
  return (
    <li className={cn(
      "notification-item group relative flex items-start gap-3 rounded-xl border transition-[background-color,border-color,opacity] duration-200",
      dense ? "p-3" : "p-4",
      unread ? "border-brand-green/30 bg-brand-green-soft/50" : "border-line bg-white",
      removing && "opacity-50",
    )}>
      <span role="img" aria-label={label} className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", tone)}><Icon size={18} /></span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 pr-7">
        {n.link ? (
          <Link href={n.link} onClick={() => onOpen(n)} className="rounded-sm after:absolute after:inset-0 after:rounded-xl hover:underline">{title}</Link>
        ) : title}
        <p className={cn("text-body-sm text-ink-soft", dense && "line-clamp-2")}>{n.body}</p>
        <p className="flex items-center gap-2 text-caption text-muted">
          <time dateTime={n.createdAt}>{relativeTime(n.createdAt)}</time>
          {unread ? <span className="inline-flex items-center gap-1 font-semibold text-brand-green"><span aria-hidden="true" className="size-1.5 rounded-full bg-brand-green" />New</span> : null}
        </p>
        {!n.link && unread ? (
          <button type="button" onClick={() => onOpen(n)} className="relative z-[1] self-start rounded-sm text-caption font-semibold text-brand-green hover:underline">Mark as read</button>
        ) : null}
      </div>
      <button type="button" disabled={removing} onClick={() => onRemove(n)} aria-label={`Clear notification: ${n.title}`}
        className="absolute top-2 right-2 z-[1] inline-flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-cream hover:text-ink">
        <CloseIcon size={16} />
      </button>
    </li>
  );
}

export function NotificationSkeleton({ rows = 3, dense = false }: { rows?: number; dense?: boolean }) {
  return (
    <ul className="flex flex-col gap-2" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} aria-hidden="true" className={cn("flex gap-3 rounded-xl border border-line", dense ? "p-3" : "p-4")}>
          <span className="size-9 shrink-0 animate-pulse rounded-full bg-cream" />
          <span className="flex flex-1 flex-col gap-2"><span className="h-4 w-2/3 animate-pulse rounded bg-cream" /><span className="h-3 w-full animate-pulse rounded bg-cream" /><span className="h-3 w-20 animate-pulse rounded bg-cream" /></span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The customer's notifications for one filter: loads the first page, more on request, and again whenever
 * something new arrives or another part of the page changed the list. Reading, reading all and clearing
 * update the list at once and the shared unread count from the server's answer.
 */
export function useNotificationList(filter: NotificationFilter, size: number, enabled = true) {
  const { revision } = useNotificationState();
  const [items, setItems] = useState<CustomerNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const request = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const mine = ++request.current;
    if (!quiet) setLoading(true);
    try {
      const res = await customerNotificationApi.list({ filter, page: 0, size });
      if (mine !== request.current) return; // a newer request (filter changed) has taken over
      setItems(res.notifications); setTotal(res.total); setPage(0); setError(null);
      notificationStore.setUnread(res.unread);
    } catch (e) {
      if (mine === request.current) setError((e as ApiError).message ?? "Notifications could not be loaded.");
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, [filter, size]);

  // First load and filter changes show the skeleton; a reload because something arrived does not.
  const seen = useRef<{ filter: NotificationFilter; revision: number } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    // This list's own change (read, read all, clear) is already on screen: no reload for it.
    if (seen.current !== null && seen.current.filter === filter && seen.current.revision === revision) return;
    const quiet = seen.current !== null && seen.current.filter === filter;
    // Recorded only when the load really starts: if this effect is cleaned up first (React mounts effects
    // twice in development), the next run must still load.
    const t = window.setTimeout(() => { seen.current = { filter, revision }; void load(quiet); }, 0);
    return () => window.clearTimeout(t);
  }, [enabled, filter, revision, load]);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await customerNotificationApi.list({ filter, page: page + 1, size });
      setItems((list) => [...list, ...res.notifications.filter((n) => !list.some((x) => x.id === n.id))]);
      setTotal(res.total); setPage(res.page);
    } catch (e) { setError((e as ApiError).message); } finally { setLoadingMore(false); }
  }, [filter, page, size, loadingMore]);

  /** Tells other lists on the page to reload, without reloading this one (it has already updated itself). */
  const changedHere = useCallback(() => {
    notificationStore.changed();
    seen.current = { filter, revision: notificationStore.get().revision };
  }, [filter]);

  const markRead = useCallback(async (n: CustomerNotification) => {
    if (n.readAt) return;
    const at = new Date().toISOString();
    setItems((list) => (filter === "UNREAD" ? list.filter((x) => x.id !== n.id) : list.map((x) => (x.id === n.id ? { ...x, readAt: at } : x))));
    if (filter === "UNREAD") setTotal((t) => Math.max(0, t - 1));
    try { notificationStore.setUnread((await customerNotificationApi.markRead(n.id)).unread); changedHere(); } catch { void load(true); }
  }, [filter, load, changedHere]);

  const markAllRead = useCallback(async () => {
    try {
      const { unread } = await customerNotificationApi.markAllRead();
      const at = new Date().toISOString();
      setItems((list) => (filter === "UNREAD" ? [] : list.map((x) => (x.readAt ? x : { ...x, readAt: at }))));
      if (filter === "UNREAD") setTotal(0);
      notificationStore.setUnread(unread); changedHere();
      return true;
    } catch (e) { setError((e as ApiError).message); return false; }
  }, [filter, changedHere]);

  const remove = useCallback(async (n: CustomerNotification) => {
    setRemoving(n.id);
    try {
      const { unread } = await customerNotificationApi.remove(n.id);
      setItems((list) => list.filter((x) => x.id !== n.id)); setTotal((t) => Math.max(0, t - 1));
      notificationStore.setUnread(unread); changedHere();
      return true;
    } catch (e) { setError((e as ApiError).message); return false; } finally { setRemoving(null); }
  }, [changedHere]);

  return { items, total, loading, loadingMore, error, removing, hasMore: items.length < total, reload: load, loadMore, markRead, markAllRead, remove };
}
