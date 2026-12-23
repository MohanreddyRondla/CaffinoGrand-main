"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Choice";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/Feedback";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  adminCustomerNotificationApi, KIND_LABEL, TOPIC_LABEL,
  type AnnouncementKind, type CustomerNotificationAdminView, type CustomerTopic,
} from "@/lib/customer-notifications";
import { formatDate, formatTime } from "@/lib/format";
import { SaveBar, SectionCard } from "./SettingsSections";

const CHANNELS: { key: "inApp" | "email" | "sms" | "push"; label: string; off: string }[] = [
  { key: "inApp", label: "In-app (the bell on the website)", off: "Not available" },
  { key: "email", label: "Email", off: "No email provider has been chosen" },
  { key: "sms", label: "SMS", off: "No SMS provider is set up for customer updates (login codes are separate)" },
  { key: "push", label: "Browser push", off: "No push service has been set up" },
];
const KINDS = Object.keys(KIND_LABEL) as AnnouncementKind[];
const EMPTY = { kind: "OFFERS" as AnnouncementKind, title: "", message: "", link: "" };

/**
 * Settings → Notifications → what customers are told. Two cards:
 *
 * 1. "Customer notifications": one switch per kind (orders, table bookings, party hall, offers). A kind that is
 *    off creates no customer notifications at all. Saved explicitly. Below it, which channels can deliver:
 *    only in-app is set up, and nothing is sent, or reported as sent, through the others.
 * 2. "Send an offer or announcement": a message the Owner writes. It is stored for the customers who have
 *    switched that kind on in their own settings, and for nobody else; the form says how many that is and asks
 *    before sending. Managers see both cards read-only. Provider keys are never part of this page.
 */
export function CustomerNotificationSettings({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const [view, setView] = useState<CustomerNotificationAdminView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Record<CustomerTopic, boolean>>>({});
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    adminCustomerNotificationApi.view().then((v) => { setView(v); setError(null); }, (e: ApiError) => setError(e.message));
  }, []);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);

  if (!view) {
    return (
      <SectionCard title="Customer notifications" description="What customers are told about their orders, bookings and enquiries." className="xl:col-span-2">
        {error ? (
          <div className="flex flex-col items-start gap-2"><FormError message={error} /><Button size="sm" variant="outline" onClick={load}>Try again</Button></div>
        ) : <div className="flex flex-col gap-3" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>}
      </SectionCard>
    );
  }

  const enabled = (topic: CustomerTopic) => draft[topic] ?? view.topics.find((t) => t.topic === topic)?.enabled ?? true;
  const changes = (Object.entries(draft) as [CustomerTopic, boolean][]).filter(([topic, on]) => view.topics.find((t) => t.topic === topic)?.enabled !== on);
  const dirty = changes.length > 0;
  const offersOn = view.topics.find((t) => t.topic === "OFFERS")?.enabled ?? true;
  const audience = view.audiences.find((a) => a.kind === form.kind)?.optedIn ?? 0;

  async function saveTopics() {
    if (saving) return;
    setSaving(true);
    try {
      setView(await adminCustomerNotificationApi.saveTopics(changes.map(([topic, on]) => ({ topic, enabled: on }))));
      setDraft({});
      toast.show("Customer notification settings saved.", "success");
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setSaving(false);
    }
  }

  function review() {
    const e: Record<string, string> = {};
    if (!form.title.trim()) e.title = "Enter a title";
    if (!form.message.trim()) e.message = "Enter the message";
    if (form.link.trim() && !/^\/[A-Za-z0-9/_-]*$/.test(form.link.trim())) e.link = "Use a page on this website, starting with /, for example /menu";
    setFieldErrors(e);
    if (Object.keys(e).length === 0) setConfirm(true);
  }

  async function send() {
    setSending(true);
    try {
      const next = await adminCustomerNotificationApi.announce({ kind: form.kind, title: form.title.trim(), message: form.message.trim(), link: form.link.trim() });
      setView(next);
      const n = next.announcements[0]?.recipients ?? 0;
      toast.show(`Sent to ${n} ${n === 1 ? "customer" : "customers"}.`, "success");
      setForm(EMPTY);
      setConfirm(false);
    } catch (err) {
      const a = err as ApiError;
      setFieldErrors(a.fields?.length ? Object.fromEntries(a.fields.map((f) => [f.field, f.message])) : { form: a.message });
      setConfirm(false);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <SectionCard title="Customer notifications" readOnly={!canEdit}
        description="What customers are told, under the bell on the website. A kind that is switched off creates no customer notifications. Customers can also switch kinds off for themselves."
        footer={canEdit ? <SaveBar dirty={dirty} saving={saving} onSave={() => void saveTopics()} onReset={() => setDraft({})} /> : undefined}>
        <div className="flex flex-col gap-3">
          {view.topics.map((t) => (
            <div key={t.topic} className={cn("rounded-xl border px-4 py-3 transition-colors duration-200", enabled(t.topic) ? "border-brand-green/40 bg-brand-green-soft/40" : "border-line")}>
              <Toggle checked={enabled(t.topic)} disabled={!canEdit} label={TOPIC_LABEL[t.topic].label} description={TOPIC_LABEL[t.topic].description}
                onChange={(v) => setDraft((d) => ({ ...d, [t.topic]: v }))} />
            </div>
          ))}
        </div>
        <dl className="flex flex-col gap-2.5 rounded-xl border border-line bg-cream px-4 py-3.5" aria-label="Customer delivery channels">
          {CHANNELS.map((c) => (
            <div key={c.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
              <dt className="flex min-w-0 flex-col">
                <span className="text-body-sm font-semibold text-ink">{c.label}</span>
                {!view.channels[c.key] ? <span className="text-caption text-muted">{c.off}</span> : null}
              </dt>
              <dd><Badge tone={view.channels[c.key] ? "success" : "neutral"}>{view.channels[c.key] ? "Available" : "Unavailable"}</Badge></dd>
            </div>
          ))}
        </dl>
        <p className="text-caption text-muted">
          Email, SMS and push for customer updates need a provider to be chosen and configured on the server. Until then nothing is sent through them, and no key is ever shown or entered here.
        </p>
        {error ? <FormError message={error} /> : null}
      </SectionCard>

      <SectionCard title="Send an offer or announcement" readOnly={!canEdit}
        description="Reaches only customers who have switched that kind of message on in their own settings. It cannot be recalled once sent.">
        {!offersOn ? <Alert tone="warning" size="sm">Offers and announcements are switched off. Switch them on in Customer notifications to send one.</Alert> : null}
        {canEdit ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-4 sm:grid-cols-2">
              <Select label="Kind of message" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value as AnnouncementKind }))}
                options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
              <Input label="Page to open" optional maxLength={200} placeholder="/menu" hint="A page on this website" value={form.link} error={fieldErrors.link}
                onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))} />
            </div>
            <Input label="Title" required maxLength={120} value={form.title} error={fieldErrors.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            <Textarea label="Message" required rows={3} maxLength={500} value={form.message} error={fieldErrors.message ?? fieldErrors.kind}
              onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} />
            {fieldErrors.form ? <FormError message={fieldErrors.form} /> : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" disabled={!offersOn || audience === 0} onClick={review}>Review and send</Button>
              <span className="text-caption text-muted" aria-live="polite">
                {audience === 0 ? `No customer has opted in to "${KIND_LABEL[form.kind]}" yet, so there is nobody to send this to.`
                  : `${audience} ${audience === 1 ? "customer has" : "customers have"} opted in to "${KIND_LABEL[form.kind]}".`}
              </span>
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-2">
          <p className="text-caption font-semibold tracking-[0.06em] text-muted uppercase">Recently sent</p>
          {view.announcements.length === 0 ? <p className="text-body-sm text-ink-soft">Nothing has been sent yet.</p> : (
            <ul className="flex flex-col gap-2">
              {view.announcements.map((a) => (
                <li key={a.id} className="flex flex-col gap-0.5 rounded-xl border border-line px-4 py-3">
                  <span className="text-body-sm font-semibold text-ink">{a.title}</span>
                  <span className="text-body-sm text-ink-soft">{a.body}</span>
                  <span className="text-caption text-muted">{KIND_LABEL[a.kind]} · {formatDate(a.sentAt)}, {formatTime(a.sentAt)} · {a.recipients} {a.recipients === 1 ? "customer" : "customers"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>

      <ConfirmDialog open={confirm} title={`Send to ${audience} ${audience === 1 ? "customer" : "customers"}?`}
        description={`"${form.title.trim()}" will appear under the bell for every customer who opted in to "${KIND_LABEL[form.kind]}". It cannot be recalled.`}
        confirmLabel={sending ? "Sending…" : "Send now"} cancelLabel="Keep editing" onConfirm={() => void send()} onCancel={() => setConfirm(false)} />
    </>
  );
}