"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NotificationList, useStaffNotifications } from "@/components/admin/Notifications";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { adminNotificationApi, type NotificationPage } from "@/lib/admin-notifications";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { NotificationPreferences } from "../settings/NotificationPreferences";

const PAGE_SIZE = 20;

/**
 * Every notification stored for the signed-in staff member, newest first, paged on the server, with
 * an "Unread" filter and "Mark all as read". It re-reads whenever the bell reports a change (a new
 * notification arriving live, or something marked read elsewhere), so the page and the bell agree.
 */
export function NotificationsBoard({ staff }: { staff: StaffProfile }) {
  const toast = useToast();
  const { unread, markAllRead, revision } = useStaffNotifications();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<NotificationPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const request = useRef(0);
  const load = useCallback(() => {
    const id = ++request.current;
    adminNotificationApi.list({ unreadOnly, page, size: PAGE_SIZE }).then(
      (p) => { if (id === request.current) { setData(p); setError(null); } },
      (e: ApiError) => { if (id === request.current) setError(e.message); },
    );
  }, [unreadOnly, page]);

  // `revision` changes on every push, refresh and read, so the list follows the bell.
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load, revision]);

  async function readAll() {
    if (busy) return;
    setBusy(true);
    try {
      await markAllRead();
      toast.show("All notifications marked as read.", "success");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <p className="text-body-sm text-ink-soft" aria-live="polite">
        {data ? `${data.total} ${data.total === 1 ? "notification" : "notifications"}${unreadOnly ? " unread" : ""} · ${unread} unread in total`
          : error ? "Your notifications could not be loaded." : "Loading your notifications…"}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Notifications to show" className="flex gap-2">
          <Chip selected={!unreadOnly} onClick={() => { setUnreadOnly(false); setPage(0); }}>All</Chip>
          <Chip selected={unreadOnly} onClick={() => { setUnreadOnly(true); setPage(0); }} count={unread}>Unread</Chip>
        </div>
        <Button size="sm" variant="outline" loading={busy} disabled={unread === 0} onClick={() => void readAll()}>Mark all as read</Button>
      </div>
      <section aria-label="Notifications" className="rounded-lg border border-line bg-white p-4">
        <NotificationList items={data?.notifications ?? null} error={error} onRetry={load}
          emptyTitle={unreadOnly ? "No unread notifications" : "No notifications yet"}
          emptyText={unreadOnly ? "You have read everything." : "New orders, bookings, enquiries and payments will appear here."} />
        {data && data.total > 0 ? (
          <div className="mt-4 border-t border-line pt-3">
            <Pagination page={data.page + 1} totalPages={data.totalPages} totalItems={data.total} pageSize={data.size} onPageChange={(p) => setPage(p - 1)} />
          </div>
        ) : null}
      </section>
      <p className="text-caption text-muted">You see only your own notifications. Choose which kinds you receive below.</p>
      {/* Here as well as in Settings, because not every role can open Settings (Kitchen staff cannot). */}
      <NotificationPreferences staff={staff} />
    </div>
  );
}
