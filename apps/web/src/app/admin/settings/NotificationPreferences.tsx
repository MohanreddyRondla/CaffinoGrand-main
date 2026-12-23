"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Choice";
import { Skeleton } from "@/components/ui/Feedback";
import { FormError } from "@/components/ui/FormError";
import { useToast } from "@/components/ui/Toast";
import { adminNotificationApi, TOPIC_LABEL, type NotificationPreference } from "@/lib/admin-notifications";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { SaveBar, SectionCard } from "./SettingsSections";

/**
 * The signed-in staff member's own in-app notification preferences: one switch per topic their role
 * can receive. Saved explicitly. Topics the role never receives are not offered at all, so a switch
 * can never promise notifications the server would not send.
 */
export function NotificationPreferences({ staff }: { staff: StaffProfile }) {
  const toast = useToast();
  const [loaded, setLoaded] = useState<NotificationPreference[] | null>(null);
  const [form, setForm] = useState<NotificationPreference[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const apply = useCallback((p: NotificationPreference[]) => { setLoaded(p); setForm(p); setError(null); }, []);
  const load = useCallback(() => {
    adminNotificationApi.preferences().then(apply, (e: ApiError) => setError(e.message));
  }, [apply]);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);

  const offered = form.filter((p) => p.available);
  const dirty = !!loaded && JSON.stringify(loaded) !== JSON.stringify(form);

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      apply(await adminNotificationApi.savePreferences(offered.map((p) => ({ topic: p.topic, enabled: p.enabled }))));
      toast.show("Notification preferences saved.", "success");
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title="Your notifications"
      description={<>What appears under the bell for {staff.displayName}. These are your own preferences; other staff choose theirs.</>}
      footer={loaded && offered.length > 0 ? (
        <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onReset={() => setForm(loaded)} label="Save preferences" />
      ) : undefined}>
      {error ? (
        <div className="flex flex-col items-start gap-2">
          <FormError message={error} />
          {!loaded ? <Button size="sm" variant="outline" onClick={load}>Try again</Button> : null}
        </div>
      ) : null}
      {!loaded && !error ? (
        <div className="flex flex-col gap-3" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
      ) : null}
      {loaded && offered.length === 0 ? <p className="text-body-sm text-ink-soft">Your role does not receive notifications.</p> : null}
      {offered.length > 0 ? (
        <div className="flex flex-col gap-3">
          {offered.map((p) => (
            <div key={p.topic} className={cn("rounded-xl border px-4 py-3 transition-colors duration-200", p.enabled ? "border-brand-green/40 bg-brand-green-soft/40" : "border-line")}>
              <Toggle checked={p.enabled} label={TOPIC_LABEL[p.topic].label} description={TOPIC_LABEL[p.topic].description}
                onChange={(v) => setForm((list) => list.map((x) => (x.topic === p.topic ? { ...x, enabled: v } : x)))} />
            </div>
          ))}
        </div>
      ) : null}
    </SectionCard>
  );
}