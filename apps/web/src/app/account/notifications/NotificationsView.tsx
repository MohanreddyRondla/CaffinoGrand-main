"use client";

import { useState } from "react";
import { AccountCard } from "@/components/account/AccountContext";
import { NotificationItem, NotificationSkeleton, useNotificationList } from "@/components/notifications/NotificationParts";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { EmptyState } from "@/components/ui/Feedback";
import { BellIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { useNotificationPolling, useNotificationState, type NotificationFilter } from "@/lib/customer-notifications";

const FILTERS: { key: NotificationFilter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "UNREAD", label: "Unread" },
  { key: "ORDERS", label: "Order updates" },
  { key: "BOOKINGS", label: "Booking updates" },
  { key: "OFFERS", label: "Offers" },
];

const EMPTY: Record<NotificationFilter, { title: string; text: string }> = {
  ALL: { title: "No notifications yet", text: "Updates about your orders, table bookings and party hall enquiries will appear here." },
  UNREAD: { title: "You're all caught up", text: "There is nothing unread." },
  ORDERS: { title: "No order updates", text: "When you place an order, its progress will appear here." },
  BOOKINGS: { title: "No booking updates", text: "Updates about table bookings and party hall enquiries will appear here." },
  OFFERS: { title: "No offers", text: "Offers and announcements appear here only if you switch them on in Settings." },
};

/**
 * My Account → Notifications: the customer's notification history, filtered by kind, with read, read all,
 * clear and "show more". New notifications appear without a refresh (the unread count is checked in the
 * background and the list reloads when it changes).
 */
export default function NotificationsView() {
  useNotificationPolling(true);
  const { unread } = useNotificationState();
  const toast = useToast();
  const [filter, setFilter] = useState<NotificationFilter>("ALL");
  const list = useNotificationList(filter, 15);

  return (
    <AccountCard
      title="Notifications"
      action={
        <div className="flex items-center gap-3">
          <span className="text-caption text-muted" aria-live="polite">{unread === 0 ? "All read" : `${unread} unread`}</span>
          <Button size="sm" variant="outline" disabled={unread === 0}
            onClick={async () => { if (await list.markAllRead()) toast.show("All notifications marked as read."); }}>
            Mark all as read
          </Button>
        </div>
      }
    >
      <div role="group" aria-label="Filter notifications" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1.5">
        {FILTERS.map((f) => <Chip key={f.key} selected={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</Chip>)}
      </div>

      {list.loading ? <NotificationSkeleton rows={4} /> : list.error && list.items.length === 0 ? (
        <EmptyState title="Notifications could not be loaded" description={list.error} action={<Button variant="outline" onClick={() => void list.reload()}>Try again</Button>} />
      ) : list.items.length === 0 ? (
        <EmptyState icon={<BellIcon />} title={EMPTY[filter].title} description={EMPTY[filter].text}
          action={filter === "OFFERS" ? <ButtonLink href="/account/settings" variant="outline" arrow>Notification settings</ButtonLink> : undefined} />
      ) : (
        <>
          <ul key={filter} className="notification-list flex flex-col gap-2.5">
            {list.items.map((n) => (
              <NotificationItem key={n.id} n={n} removing={list.removing === n.id} onOpen={(x) => void list.markRead(x)}
                onRemove={async (x) => { if (await list.remove(x)) toast.show("Notification cleared."); }} />
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-caption text-muted">Showing {list.items.length} of {list.total}</p>
            {list.hasMore ? <Button variant="outline" size="sm" loading={list.loadingMore} onClick={() => void list.loadMore()}>Show more</Button> : null}
          </div>
        </>
      )}
    </AccountCard>
  );
}