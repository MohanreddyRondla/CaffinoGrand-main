"use client";

import { useState } from "react";
import { AccountCard } from "@/components/account/AccountContext";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/Toast";
import { useApiQuery } from "@/hooks/useApiCall";
import { ApiError } from "@/lib/api";
import { customerApi } from "@/lib/customer-api";
import type { NotificationPreference } from "@/lib/types";
import { NotificationPreferencesCard } from "./NotificationPreferencesCard";

const CATEGORIES: Array<{ key: NotificationPreference["category"]; label: string; text: string }> = [
  { key: "ORDER_UPDATES", label: "Order updates", text: "Order accepted, ready for pickup." },
  { key: "BOOKING_UPDATES", label: "Booking updates", text: "Table bookings and party hall enquiries." },
  { key: "MARKETING", label: "Offers", text: "Special offers from Caffino Grand. Off unless you turn it on." },
];
const CHANNELS: Array<{ key: NotificationPreference["channel"]; label: string }> = [
  { key: "WHATSAPP", label: "WhatsApp" },
  { key: "SMS", label: "SMS" },
  { key: "EMAIL", label: "Email" },
];

export default function SettingsPage() {
  const { data, error, loading, reload } = useApiQuery(customerApi.preferences);
  const toast = useToast();
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const key = (p: { channel: string; category: string }) => `${p.channel}:${p.category}`;
  const value = (channel: string, category: string) => {
    const k = `${channel}:${category}`;
    return k in draft ? draft[k] : !!data?.find((p) => key(p) === k)?.enabled;
  };
  const dirty = Object.keys(draft).length > 0;

  async function save() {
    setSaving(true);
    try {
      const changes = Object.entries(draft).map(([k, enabled]) => {
        const [channel, category] = k.split(":") as [NotificationPreference["channel"], NotificationPreference["category"]];
        return { channel, category, enabled };
      });
      await customerApi.updatePreferences(changes);
      setDraft({});
      await reload();
      toast.show("Notification preferences saved.");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <NotificationPreferencesCard />
      <AccountCard title="WhatsApp, SMS and email">
        <p className="text-body-sm text-ink-soft">
          Login codes (OTP) are always sent by SMS. Updates by WhatsApp, SMS and email are not being sent yet; your choices here are saved for when they are.
        </p>
        {loading ? (
          <div className="h-40 animate-pulse rounded-lg bg-cream" aria-busy="true" />
        ) : error ? (
          <EmptyState title="Preferences could not be loaded" description={error.message} action={<Button variant="outline" onClick={() => void reload()}>Try again</Button>} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-body-sm">
                <caption className="sr-only">Notification preferences by channel</caption>
                <thead>
                  <tr className="bg-cream">
                    <th scope="col" className="px-2 py-3 text-left text-caption sm:px-4 font-normal text-muted">Notification</th>
                    {CHANNELS.map((c) => <th key={c.key} scope="col" className="px-1.5 py-3 text-center text-caption sm:px-4 font-normal text-muted">{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {CATEGORIES.map((cat) => (
                    <tr key={cat.key} className="border-t border-line">
                      <th scope="row" className="px-2 py-3 text-left font-normal sm:px-4">
                        <span className="block font-semibold text-ink">{cat.label}</span>
                        <span className="text-caption text-muted">{cat.text}</span>
                      </th>
                      {CHANNELS.map((ch) => (
                        <td key={ch.key} className="px-1.5 py-3 text-center sm:px-4">
                          <input
                            type="checkbox"
                            aria-label={`${cat.label} by ${ch.label}`}
                            checked={value(ch.key, cat.key)}
                            onChange={(e) => setDraft((d) => ({ ...d, [`${ch.key}:${cat.key}`]: e.target.checked }))}
                            className="size-5 cursor-pointer accent-brand-green"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-3">
              <Button onClick={() => void save()} loading={saving} disabled={!dirty}>Save preferences</Button>
              {dirty ? <Button variant="ghost" onClick={() => setDraft({})}>Discard changes</Button> : null}
            </div>
          </>
        )}
      </AccountCard>
      <AccountCard title="Log out">
        <p className="text-body-sm text-ink-soft">Log out of Caffino Grand on this device. You can log in again any time with your mobile number.</p>
        <div><LogoutButton audience="customer" /></div>
      </AccountCard>
    </>
  );
}
