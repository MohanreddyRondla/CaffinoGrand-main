"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { AlertIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { adminSettingsApi, type SettingsView } from "@/lib/admin-settings";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { StaffProfile } from "@/lib/auth";
import { SetupDrawer } from "../bookings/SetupDrawer";
import { HallSetupDrawer } from "../party-hall/HallSetupDrawer";
import { CustomerNotificationSettings } from "./CustomerNotificationSettings";
import { NotificationPreferences } from "./NotificationPreferences";
import {
  ChannelsCard, HoursSection, OrderingSection, PartyHallSection, PaymentsSection, PoliciesSection, ProfileSection, TableBookingSection,
} from "./SettingsSections";

const TABS = [
  { key: "profile", label: "Business profile" },
  { key: "hours", label: "Hours" },
  { key: "ordering", label: "Ordering" },
  { key: "payments", label: "Payments and GST" },
  { key: "table-booking", label: "Table booking" },
  { key: "party-hall", label: "Party hall" },
  { key: "notifications", label: "Notifications" },
  { key: "policies", label: "Policies" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

/**
 * Settings (approved design "Admin – Settings": restaurant, ordering, booking and payments), split
 * into sections. Each section has its own explicit Save; nothing is saved automatically and saving
 * one section never changes another. Leaving a section with unsaved changes asks first.
 *
 * Owners can change settings; Managers see them read-only (settings.view). The API enforces both.
 * Table booking and party hall open their existing setup drawers, so those rules live in one place.
 */
export function SettingsBoard({ staff }: { staff: StaffProfile }) {
  const toast = useToast();
  const [view, setView] = useState<SettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("profile");
  const [dirty, setDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<TabKey | null>(null);
  const [bookingSetup, setBookingSetup] = useState(false);
  const [hallSetup, setHallSetup] = useState(false);

  const load = useCallback(() => {
    adminSettingsApi.get().then((v) => { setView(v); setError(null); }, (e: ApiError) => setError(e.message));
  }, []);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);

  // The browser's own "leave site?" prompt while something is unsaved.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const onSaved = useCallback((v: SettingsView, message: string) => {
    setView(v);
    setDirty(false);
    toast.show(message, "success");
  }, [toast]);
  const onDirty = useCallback((d: boolean) => setDirty(d), []);

  const choose = (next: TabKey) => {
    if (next === tab) return;
    if (dirty) setPendingTab(next);
    else setTab(next);
  };

  // Keep the selected pill in view when the row of sections scrolls sideways (small screens).
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rail.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const box = rail.current;
    if (!el || !box || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [tab, view]);

  if (error && !view) {
    return <EmptyState icon={<AlertIcon />} title="Settings could not be loaded" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />;
  }
  if (!view) {
    return (
      // Same footprint as the loaded page: the row of sections, then a card with a few field rows.
      <div className="flex flex-col gap-5" aria-busy="true">
        <p className="sr-only" role="status">Loading settings…</p>
        <div className="flex gap-2 overflow-hidden rounded-2xl border border-line bg-white p-1.5 shadow-sm">
          {["w-28", "w-16", "w-20", "w-36", "w-28", "w-24", "w-28", "w-20"].map((w, i) => <Skeleton key={i} className={cn("h-10 shrink-0 rounded-full", w)} />)}
        </div>
        <div className="flex flex-col gap-5 rounded-2xl border border-line bg-white p-5 shadow-sm md:p-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-full max-w-xl" />
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
        </div>
      </div>
    );
  }

  // Forms are keyed by the settings version, so after any save they start again from what the server stored.
  const section = { view, onSaved, onDirty };
  return (
    <div className="flex flex-col gap-5">
      {!view.canEdit ? (
        <Alert tone="info" title="View only">Only the Owner can change settings. You can see what is configured.</Alert>
      ) : null}
      {error ? <Alert tone="error" role="alert" action={<Button size="sm" variant="outline" onClick={load}>Reload</Button>}>{error}</Alert> : null}

      {/*
        Sections: a rail of pills. One row that scrolls sideways when it does not fit (labels never wrap);
        the selected section is green. A gold dot marks the section that has unsaved changes.
      */}
      <div ref={rail} role="group" aria-label="Settings sections"
        className="settings-rail flex gap-1.5 overflow-x-auto rounded-2xl border border-line bg-white p-1.5 shadow-sm">
        {TABS.map((t) => {
          const selected = tab === t.key;
          return (
            <button key={t.key} type="button" aria-pressed={selected} onClick={() => choose(t.key)}
              className={cn(
                "relative inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-label font-semibold whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 lg:h-10",
                selected ? "bg-brand-green text-white shadow-sm" : "text-ink-soft hover:bg-brand-green-soft hover:text-ink",
              )}>
              {t.label}
              {selected && dirty ? <span aria-hidden="true" title="Unsaved changes" className="size-2 rounded-full bg-brand-gold" /> : null}
            </button>
          );
        })}
      </div>

      {/* The section uses the full content width; `key` replays the short entrance when the section changes. */}
      <div id="settings-section" key={tab} className="settings-section flex flex-col gap-5">
        {tab === "profile" ? <ProfileSection key={view.version} {...section} /> : null}
        {tab === "hours" ? <HoursSection key={view.version} {...section} /> : null}
        {tab === "ordering" ? <OrderingSection key={view.version} {...section} /> : null}
        {tab === "payments" ? <PaymentsSection key={view.version} {...section} /> : null}
        {tab === "table-booking" ? <TableBookingSection view={view} onOpenSetup={() => setBookingSetup(true)} /> : null}
        {tab === "party-hall" ? <PartyHallSection view={view} onOpenSetup={() => setHallSetup(true)} /> : null}
        {tab === "notifications" ? (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2">
            <NotificationPreferences staff={staff} />
            <ChannelsCard view={view} />
            <CustomerNotificationSettings canEdit={view.canEdit} />
          </div>
        ) : null}
        {tab === "policies" ? <PoliciesSection key={view.version} {...section} /> : null}
      </div>

      <ConfirmDialog open={pendingTab !== null} tone="danger" title="Discard unsaved changes?"
        description="You have changes in this section that have not been saved. They will be lost if you leave it."
        confirmLabel="Discard changes" cancelLabel="Keep editing"
        onConfirm={() => { if (pendingTab) setTab(pendingTab); setDirty(false); setPendingTab(null); }}
        onCancel={() => setPendingTab(null)} />
      <SetupDrawer open={bookingSetup} onClose={() => setBookingSetup(false)} onChanged={load} />
      <HallSetupDrawer open={hallSetup} onClose={() => setHallSetup(false)} onChanged={load} />
    </div>
  );
}
