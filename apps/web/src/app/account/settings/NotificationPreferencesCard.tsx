"use client";

import { useCallback, useEffect, useState } from "react";
import { AccountCard } from "@/components/account/AccountContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Choice";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { customerNotificationApi, PREFERENCE_GROUPS, type CustomerPreferences, type PreferenceKey } from "@/lib/customer-notifications";

const CHANNELS: { key: "inApp" | "email" | "sms" | "push"; label: string; text: string }[] = [
  { key: "inApp", label: "In-app notifications", text: "Under the bell on this website" },
  { key: "email", label: "Email", text: "Not available yet" },
  { key: "sms", label: "SMS", text: "Not available yet (login codes are still sent by SMS)" },
  { key: "push", label: "Browser push", text: "Not available yet" },
];

/**
 * My Account → Settings → what the customer is told about, in the app. Order, booking and party hall updates
 * are on until switched off; every promotional kind is off until switched on. Saved explicitly, and only the
 * switches that changed are sent. A kind the restaurant has paused, or does not send yet, says so and cannot
 * be switched. Channels that are not set up are shown as not available: nothing is sent through them.
 */
export function NotificationPreferencesCard() {
  const toast = useToast();
  const [data, setData] = useState<CustomerPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Record<PreferenceKey, boolean>>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    customerNotificationApi.preferences().then((d) => { setData(d); setError(null); }, (e: ApiError) => setError(e.message));
  }, []);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);

  const saved = (key: PreferenceKey) => data?.preferences.find((p) => p.key === key);
  const value = (key: PreferenceKey) => draft[key] ?? saved(key)?.enabled ?? false;
  const changes = (Object.entries(draft) as [PreferenceKey, boolean][]).filter(([key, enabled]) => saved(key)?.enabled !== enabled);
  const dirty = changes.length > 0;

  async function save() {
    if (saving || !dirty) return;
    setSaving(true);
    try {
      setData(await customerNotificationApi.savePreferences(changes.map(([key, enabled]) => ({ key, enabled }))));
      setDraft({});
      toast.show("Notification settings saved.");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountCard title="Notification preferences">
      <p className="text-body-sm text-ink-soft">Choose which updates appear under the bell. Updates about something you ordered or booked are not marketing.</p>
      {!data && !error ? (
        <div className="flex flex-col gap-3" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : !data ? (
        <EmptyState title="Notification preferences could not be loaded" description={error ?? ""} action={<Button variant="outline" onClick={load}>Try again</Button>} />
      ) : (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            {PREFERENCE_GROUPS.map((g) => {
              const paused = data.preferences.some((p) => p.topic === g.topic && p.paused);
              return (
                <section key={g.topic} aria-labelledby={`pref-${g.topic}`} className="flex flex-col gap-3 rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id={`pref-${g.topic}`} className="text-label font-semibold text-ink">{g.title}</h3>
                    {paused ? <Badge tone="neutral">Paused by the restaurant</Badge> : null}
                  </div>
                  {g.note ? <p className="text-caption text-muted">{g.note}</p> : null}
                  {paused ? <p className="text-caption text-muted">The restaurant is not sending these at the moment. Your choices are kept.</p> : null}
                  <div className="flex flex-col gap-3">
                    {g.keys.map((k) => {
                      const p = saved(k.key);
                      const unavailable = !!p && !p.sent;
                      return (
                        <div key={k.key} className={cn(unavailable && "opacity-70")}>
                          <Toggle checked={unavailable ? false : value(k.key)} disabled={unavailable} label={k.label}
                            description={unavailable ? "Not available yet" : k.description}
                            onChange={(v) => setDraft((d) => ({ ...d, [k.key]: v }))} />
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          <section aria-labelledby="pref-channels" className="flex flex-col gap-3 rounded-xl border border-line bg-warm-white p-4">
            <h3 id="pref-channels" className="text-label font-semibold text-ink">Where you receive them</h3>
            <ul className="grid gap-3 sm:grid-cols-2">
              {CHANNELS.map((c) => {
                const on = data.channels[c.key];
                return (
                  <li key={c.key} className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 flex-col">
                      <span className="text-body-sm font-semibold text-ink">{c.label}</span>
                      <span className="text-caption text-muted">{on ? c.text : c.key === "inApp" ? "Not available" : c.text}</span>
                    </span>
                    <Badge tone={on ? "success" : "neutral"}>{on ? "On" : "Not available"}</Badge>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => void save()} loading={saving} disabled={!dirty}>Save notification settings</Button>
            {dirty ? <Button variant="ghost" disabled={saving} onClick={() => setDraft({})}>Discard</Button> : null}
            <span className="text-caption text-muted" aria-live="polite">{dirty ? "You have unsaved changes." : ""}</span>
          </div>
        </>
      )}
    </AccountCard>
  );
}