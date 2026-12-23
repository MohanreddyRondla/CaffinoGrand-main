"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { CountBadge } from "@/components/ui/CountBadge";
import { Skeleton } from "@/components/ui/Feedback";
import { BellIcon, CheckIcon } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/Modal";
import { adminNotificationApi, TOPIC_LABEL, type StaffNotification } from "@/lib/admin-notifications";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import { useStaffNotificationStream } from "@/lib/notification-stream";

/** How many notifications the panel shows; the rest are on the notifications page. */
const PANEL_SIZE = 10;

type NotificationsValue = {
  unread: number;
  recent: StaffNotification[] | null;
  error: string | null;
  refresh: () => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  /** Changes whenever the stored notifications may have changed (a push, a refresh, a read): lists re-read on it. */
  revision: number;
};

const NotificationsContext = createContext<NotificationsValue | null>(null);

/**
 * Staff notifications for the whole admin frame: the unread count and the most recent notifications,
 * read from the API (so they survive a refresh, signing out and a server restart) and kept current by
 * the live channel. A pushed notification is added to the list and the count comes from the server.
 * After a reconnect, when the tab becomes visible, and once a minute, the list is re-read, so nothing
 * stored while offline is missed. Read state is changed on the server first; the screen follows.
 */
export function StaffNotificationsProvider({ children }: { children: ReactNode }) {
  const [unread, setUnread] = useState(0);
  const [recent, setRecent] = useState<StaffNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const request = useRef(0);
  const refresh = useCallback(() => {
    const id = ++request.current;
    adminNotificationApi.list({ page: 0, size: PANEL_SIZE }).then(
      (p) => {
        if (id !== request.current) return;
        setRecent(p.notifications);
        setUnread(p.unread);
        setError(null);
        setRevision((n) => n + 1);
      },
      (e: ApiError) => { if (id === request.current) setError(e.message); },
    );
  }, []);

  useEffect(() => { const t = window.setTimeout(refresh, 0); return () => window.clearTimeout(t); }, [refresh]);

  useStaffNotificationStream(
    (push) => {
      setRecent((list) => [push.notification, ...(list ?? []).filter((n) => n.id !== push.notification.id)].slice(0, PANEL_SIZE));
      setUnread(push.unread);
      setRevision((n) => n + 1);
    },
    refresh,
    refresh,
  );

  const markRead = useCallback(async (id: string) => {
    const { unread: left } = await adminNotificationApi.markRead(id);
    const now = new Date().toISOString();
    setRecent((list) => list?.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: now } : n)) ?? list);
    setUnread(left);
    setRevision((n) => n + 1);
  }, []);

  const markAllRead = useCallback(async () => {
    const { unread: left } = await adminNotificationApi.markAllRead();
    const now = new Date().toISOString();
    setRecent((list) => list?.map((n) => (n.readAt ? n : { ...n, readAt: now })) ?? list);
    setUnread(left);
    setRevision((n) => n + 1);
  }, []);

  const value = useMemo(() => ({ unread, recent, error, refresh, markRead, markAllRead, revision }), [unread, recent, error, refresh, markRead, markAllRead, revision]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useStaffNotifications(): NotificationsValue {
  const value = useContext(NotificationsContext);
  if (!value) throw new Error("useStaffNotifications must be used inside <StaffNotificationsProvider>");
  return value;
}

/** "just now", "8 min ago", "3 h ago", then the date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return formatDate(iso);
}

/**
 * The bell in the admin header and mobile app bar: unread count, and a panel with the recent
 * notifications, "Mark all as read" and "View all notifications". The panel is the shared side sheet
 * (focus moves in, Esc closes, focus returns to the bell), so it works the same on desktop and phones.
 *
 * `tone="dark"` is for the deep-green mobile app bar.
 */
export function NotificationBell({ tone = "light" }: { tone?: "light" | "dark" }) {
  const { unread, recent, error, refresh, markAllRead } = useStaffNotifications();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const openPanel = () => { setActionError(null); setOpen(true); refresh(); };

  async function readAll() {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await markAllRead();
    } catch (e) {
      setActionError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors",
          tone === "dark" ? "text-white hover:bg-white/10 active:bg-white/15" : "text-ink-soft hover:bg-cream hover:text-ink active:bg-line",
        )}
      >
        <BellIcon size={22} />
        <CountBadge count={unread} label="unread notifications" className="absolute top-1 right-1" />
      </button>
      {/* The count for screen readers when it changes while the page is open. */}
      <span className="sr-only" role="status" aria-live="polite">{unread > 0 ? `${unread} unread ${unread === 1 ? "notification" : "notifications"}` : ""}</span>

      <Drawer open={open} onClose={() => setOpen(false)} title="Notifications" width={420}
        footer={<Link href="/admin/notifications" onClick={() => setOpen(false)}
          className="inline-flex h-12 items-center justify-center rounded-md border-[1.5px] border-brand-green px-6 text-body font-semibold text-brand-green transition-colors hover:bg-brand-green-soft">
          View all notifications
        </Link>}>
        <div className="flex flex-col gap-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-sm text-ink-soft" aria-live="polite">
              {recent === null && !error ? "Loading…" : unread > 0 ? `${unread} unread` : "No unread notifications"}
            </p>
            <Button size="sm" variant="ghost" loading={busy} disabled={unread === 0} onClick={() => void readAll()}>Mark all as read</Button>
          </div>
          {actionError ? <p role="alert" className="rounded-md bg-error-bg px-3 py-2 text-body-sm text-ink">{actionError}</p> : null}
          <NotificationList items={recent} error={error} onRetry={refresh} onNavigate={() => setOpen(false)}
            emptyTitle="No notifications yet" emptyText="New orders, bookings, enquiries and payments will appear here." />
        </div>
      </Drawer>
    </>
  );
}

/**
 * A list of notifications: unread ones are marked with a dot and bold title (and "Unread" for screen
 * readers), each opens the screen it is about and is marked read on the way, and each unread one has
 * its own "Mark as read" button. A failed load shows the error with a retry, never an empty list.
 */
export function NotificationList({ items, error, onRetry, onNavigate, emptyTitle, emptyText }: {
  items: StaffNotification[] | null;
  error: string | null;
  onRetry: () => void;
  /** Called when a notification is opened (e.g. to close the panel). */
  onNavigate?: () => void;
  emptyTitle: string;
  emptyText: string;
}) {
  const { markRead } = useStaffNotifications();
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function read(n: StaffNotification) {
    if (n.readAt || pending) return true;
    setPending(n.id);
    setFailed(null);
    try {
      await markRead(n.id);
      return true;
    } catch (e) {
      setFailed((e as ApiError).message);
      return false;
    } finally {
      setPending(null);
    }
  }

  async function open(n: StaffNotification) {
    await read(n);
    if (n.link) {
      onNavigate?.();
      router.push(n.link);
    }
  }

  if (error && items === null) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-md bg-error-bg px-4 py-3">
        <p role="alert" className="text-body-sm text-ink">Notifications could not be loaded. {error}</p>
        <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  if (items === null) {
    return <div className="flex flex-col gap-2" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>;
  }
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line px-6 py-10 text-center">
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-brand-green-soft text-brand-green"><BellIcon size={22} /></span>
        <p className="text-body font-semibold text-ink">{emptyTitle}</p>
        <p className="text-body-sm text-ink-soft">{emptyText}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {error ? <p role="status" className="text-caption text-muted">Could not refresh just now. Showing the last notifications read.</p> : null}
      {failed ? <p role="alert" className="rounded-md bg-error-bg px-3 py-2 text-body-sm text-ink">{failed}</p> : null}
      <ul className="flex flex-col gap-2">
        {items.map((n) => {
          const isUnread = !n.readAt;
          return (
            <li key={n.id} data-unread={isUnread || undefined}
              className={cn("flex items-start gap-2 rounded-lg border p-3", isUnread ? "border-brand-green/40 bg-brand-green-soft/50" : "border-line bg-white")}>
              <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", isUnread ? "bg-brand-green" : "bg-transparent")} />
              <button type="button" onClick={() => void open(n)} className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-sm text-left">
                <span className={cn("text-body-sm text-ink", isUnread ? "font-semibold" : "font-medium")}>
                  {isUnread ? <span className="sr-only">Unread: </span> : null}{n.title}
                </span>
                <span className="text-body-sm text-ink-soft">{n.body}</span>
                <span className="text-caption text-muted">
                  {TOPIC_LABEL[n.topic]?.label ?? n.topic} · <time dateTime={n.createdAt} title={`${formatDate(n.createdAt)} ${formatTime(n.createdAt)}`}>{timeAgo(n.createdAt)}</time>
                </span>
              </button>
              {isUnread ? (
                <button type="button" onClick={() => void read(n)} disabled={pending === n.id} aria-label={`Mark as read: ${n.title}`}
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-brand-green transition-colors hover:bg-brand-green-soft disabled:cursor-not-allowed disabled:opacity-50">
                  <CheckIcon size={18} />
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
