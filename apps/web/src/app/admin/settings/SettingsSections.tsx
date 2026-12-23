"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox, RadioGroup, Toggle } from "@/components/ui/Choice";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import {
  adminSettingsApi, DAY_NAMES, hhmm,
  type HoursService, type HoursWindow, type PackagingType, type SettingsView,
} from "@/lib/admin-settings";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";
import { formatIndianPhone } from "@/lib/format";
import { cn } from "@/lib/cn";

export type SectionProps = {
  view: SettingsView;
  /** Called with the fresh settings after a successful save. */
  onSaved: (view: SettingsView, message: string) => void;
  /** Tells the page whether this section has changes that are not saved yet. */
  onDirty: (dirty: boolean) => void;
};

const READ_ONLY = "Only the Owner can change these settings. You can view them.";
const NOT_SET = "Not set";
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;

/** Saving state shared by every section: one request at a time, field errors from the server, a clear message otherwise. */
function useSave(onSaved: SectionProps["onSaved"]) {
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function run(action: () => Promise<SettingsView>, message: string) {
    if (saving) return;
    setSaving(true);
    setErrors({});
    try {
      onSaved(await action(), message);
    } catch (err) {
      const a = err as ApiError;
      setErrors(a.fields?.length ? Object.fromEntries(a.fields.map((f) => [f.field.replace(/\[\d+\]$/, ""), f.message])) : { form: a.message });
      focusFirstProblem("#settings-section");
    } finally {
      setSaving(false);
    }
  }
  return { saving, errors, setErrors, run };
}

/** Reports "dirty" while the form differs from what was loaded. */
function useDirty(current: unknown, initial: unknown, onDirty: (dirty: boolean) => void) {
  const dirty = JSON.stringify(current) !== JSON.stringify(initial);
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  return dirty;
}

/**
 * Settings card: heading and description, body, and an actions footer. From 768px the footer stays in view at
 * the bottom of the screen while its card is on screen (long forms), so Save is always reachable; on phones it
 * sits at the end of the card, where it does not cover the form.
 */
export function SectionCard({ title, description, readOnly, children, footer, aside, className }: {
  title: string; description?: ReactNode; readOnly?: boolean; children: ReactNode; footer?: ReactNode;
  /** Status shown at the right of the heading (a badge). */
  aside?: ReactNode; className?: string;
}) {
  const id = `${title.replace(/\W+/g, "-").toLowerCase()}-title`;
  return (
    <Card as="section" padding="none" aria-labelledby={id} className={cn("settings-card flex flex-col rounded-2xl shadow-sm", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 py-4 md:px-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={id} className="text-h4 font-semibold text-ink">{title}</h3>
          {description ? <p className="max-w-3xl text-body-sm text-ink-soft">{description}</p> : null}
          {readOnly ? <p className="text-caption text-muted">{READ_ONLY}</p> : null}
        </div>
        {aside}
      </div>
      <div className="flex flex-1 flex-col gap-5 border-t border-line px-5 py-5 md:px-6">{children}</div>
      {footer ? (
        <div className="bottom-0 z-[1] flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-b-2xl border-t border-line bg-white/95 px-5 py-3.5 backdrop-blur md:sticky md:px-6">{footer}</div>
      ) : null}
    </Card>
  );
}

/** Save, discard and the unsaved-changes indicator. Save is enabled only when something has changed. */
export function SaveBar({ dirty, saving, onSave, onReset, label = "Save changes" }: { dirty: boolean; saving: boolean; onSave: () => void; onReset: () => void; label?: string }) {
  return (
    <>
      <span aria-live="polite" className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-caption font-semibold transition-colors duration-200",
        dirty ? "bg-warning-bg text-ink" : "bg-cream text-muted",
      )}>
        <span aria-hidden="true" className={cn("size-2 rounded-full transition-colors duration-200", dirty ? "bg-brand-gold-deep" : "bg-success")} />
        {dirty ? "You have unsaved changes." : "No unsaved changes."}
      </span>
      {/* The two actions stay together: on the right, or a full-width row on phones with Save the wider of the two. */}
      <div className="ml-auto flex items-center gap-2 max-sm:w-full max-sm:flex-wrap">
        <Button variant="ghost" disabled={!dirty || saving} onClick={onReset} className="max-sm:px-3!">Discard changes</Button>
        <Button variant="secondary" loading={saving} disabled={!dirty} onClick={onSave} className="max-sm:flex-1 max-sm:px-3! sm:min-w-36">{label}</Button>
      </div>
    </>
  );
}

/** A titled group of fields inside a card. */
function FieldGroup({ title, children, columns = "sm:grid-cols-2 xl:grid-cols-3" }: { title: string; children: ReactNode; columns?: string }) {
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-3">
      <p className="text-caption font-semibold tracking-[0.06em] text-muted uppercase">{title}</p>
      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-4", columns)}>{children}</div>
    </div>
  );
}

/** A labelled value shown as a small tile (summaries). */
function Tile({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-warm-white px-4 py-3">
      <dt className="text-caption text-ink-soft">{term}</dt>
      <dd className="text-body font-semibold text-ink">{children}</dd>
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-body-sm">
      <dt className="text-ink-soft">{term}</dt>
      <dd className="font-semibold text-ink">{children}</dd>
    </div>
  );
}

const unset = (v: string | number | null | undefined, suffix = "") => (v === null || v === undefined || v === "" ? <span className="font-normal text-muted">{NOT_SET}</span> : `${v}${suffix}`);

// ------------------------------------------------------------------ business profile

export function ProfileSection({ view, onSaved, onDirty }: SectionProps) {
  const p = view.profile;
  const initial = {
    name: p.name, legalName: p.legalName ?? "", gstin: p.gstin ?? "", addressLine1: p.addressLine1 ?? "", addressLine2: p.addressLine2 ?? "",
    city: p.city ?? "", state: p.state ?? "", postalCode: p.postalCode ?? "", phone: p.phone ?? "", whatsapp: p.whatsapp ?? "", email: p.email ?? "",
    latitude: p.latitude ?? "", longitude: p.longitude ?? "",
  };
  const [form, setForm] = useState(initial);
  const { saving, errors, setErrors, run } = useSave(onSaved);
  const dirty = useDirty(form, initial, onDirty);
  const off = !view.canEdit;
  const field = (key: keyof typeof initial) => ({
    value: form[key], disabled: off, error: errors[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  function save() {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = "Enter the restaurant name";
    const gstin = form.gstin.trim().toUpperCase();
    if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) e.gstin = "A GSTIN has 15 characters: 2 digits, then 13 letters or digits";
    if (form.postalCode.trim() && !/^[1-9][0-9]{5}$/.test(form.postalCode.trim())) e.postalCode = "Enter a 6-digit PIN code";
    for (const key of ["phone", "whatsapp"] as const) {
      if (form[key].trim() && !/^\+[1-9][0-9]{7,14}$/.test(form[key].trim())) e[key] = "Enter the number with the country code, e.g. +919876543210";
    }
    const lat = form.latitude.trim(), lng = form.longitude.trim();
    if ((lat === "") !== (lng === "")) e[lat === "" ? "latitude" : "longitude"] = "Enter both latitude and longitude, or neither";
    if (lat && !(Number(lat) >= -90 && Number(lat) <= 90)) e.latitude = "Latitude is between -90 and 90";
    if (lng && !(Number(lng) >= -180 && Number(lng) <= 180)) e.longitude = "Longitude is between -180 and 180";
    if (Object.keys(e).length) { setErrors(e); focusFirstProblem("#settings-section"); return; }
    void run(() => adminSettingsApi.saveProfile(view.version, {
      name: form.name.trim(), legalName: form.legalName, gstin, addressLine1: form.addressLine1, addressLine2: form.addressLine2, city: form.city,
      state: form.state, postalCode: form.postalCode.trim(), phone: form.phone.trim(), whatsapp: form.whatsapp.trim(), email: form.email.trim(),
      latitude: lat ? Number(lat) : null, longitude: lng ? Number(lng) : null,
    }), "Business profile saved.");
  }

  return (
    <SectionCard title="Business profile" readOnly={off}
      description="Shown on the website and on receipts. Leave a field empty if it has not been decided; empty fields are not shown to customers."
      footer={off ? undefined : <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => { setForm(initial); setErrors({}); }} />}>
      <FieldGroup title="Restaurant">
        <Input label="Restaurant name" required maxLength={120} {...field("name")} />
        <Input label="Legal name" optional maxLength={200} hint="As registered, for invoices" {...field("legalName")} />
        <Input label="GSTIN" optional maxLength={15} hint="15 characters" {...field("gstin")} />
      </FieldGroup>
      <FieldGroup title="Contact">
        <Input label="Email" optional type="email" maxLength={254} {...field("email")} />
        <Input label="Phone" optional inputMode="tel" maxLength={16} placeholder="+91…" hint="With country code" {...field("phone")} />
        <Input label="WhatsApp" optional inputMode="tel" maxLength={16} placeholder="+91…" hint="With country code" {...field("whatsapp")} />
      </FieldGroup>
      <FieldGroup title="Address">
        <Input label="Address line 1" optional maxLength={200} {...field("addressLine1")} />
        <Input label="Address line 2" optional maxLength={200} {...field("addressLine2")} />
        <Input label="City" optional maxLength={80} {...field("city")} />
        <Input label="State" optional maxLength={80} {...field("state")} />
        <Input label="PIN code" optional inputMode="numeric" maxLength={6} {...field("postalCode")} />
      </FieldGroup>
      <FieldGroup title="Map location">
        <Input label="Latitude" optional inputMode="decimal" maxLength={11} hint="For the map on the website" {...field("latitude")} />
        <Input label="Longitude" optional inputMode="decimal" maxLength={11} {...field("longitude")} />
      </FieldGroup>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Fixed regional settings">
        <Tile term="Time zone">{p.timezone}</Tile>
        <Tile term="Currency">{p.currency}</Tile>
      </dl>
      {errors.form ? <FormError message={errors.form} /> : null}
    </SectionCard>
  );
}

// ------------------------------------------------------------------ business hours

type HoursRow = HoursWindow & { key: string };
let hoursSeq = 0;
const toRows = (windows: HoursWindow[]): HoursRow[] => windows.map((w) => ({ ...w, opensAt: hhmm(w.opensAt), closesAt: hhmm(w.closesAt), key: `h${hoursSeq++}` }));
const stripKeys = (rows: HoursRow[]): HoursWindow[] => rows.map((r) => ({ dayOfWeek: r.dayOfWeek, opensAt: r.opensAt, closesAt: r.closesAt, closesNextDay: r.closesNextDay }));

function HoursEditor({ view, service, title, description, onSaved, onDirty }: SectionProps & { service: HoursService; title: string; description: string }) {
  const loaded = service === "restaurant" ? view.restaurantHours : view.orderingHours;
  const [rows, setRows] = useState<HoursRow[]>(() => toRows(loaded));
  const { saving, errors, setErrors, run } = useSave(onSaved);
  const initial = loaded.map((w) => ({ ...w, opensAt: hhmm(w.opensAt), closesAt: hhmm(w.closesAt) }));
  const dirty = useDirty(stripKeys(rows), initial, onDirty);
  const off = !view.canEdit;
  const update = (key: string, patch: Partial<HoursWindow>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const closedDays = DAY_NAMES.filter((_, i) => !rows.some((r) => r.dayOfWeek === i + 1));

  function save() {
    for (const r of rows) {
      const day = DAY_NAMES[r.dayOfWeek - 1];
      if (!r.opensAt || !r.closesAt) { setErrors({ form: `Enter both times for ${day}.` }); return; }
      if (!r.closesNextDay && r.closesAt <= r.opensAt) { setErrors({ form: `${day}: closing time must be after opening time, or tick “Closes after midnight”.` }); return; }
      if (r.closesNextDay && r.closesAt >= r.opensAt) { setErrors({ form: `${day}: a window that closes after midnight must close earlier than it opens (for example 18:00 to 01:00).` }); return; }
    }
    void run(() => adminSettingsApi.saveHours(view.version, service, stripKeys(rows)), `${title} saved.`);
  }

  return (
    <SectionCard title={title} description={description} readOnly={off}
      footer={off ? undefined : <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => { setRows(toRows(loaded)); setErrors({}); }} label="Save hours" />}>
      {rows.length === 0 ? <p className="text-body-sm text-ink-soft">No hours set yet.</p> : null}
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-2 items-end gap-3 rounded-xl border border-line bg-warm-white p-3 sm:grid-cols-[1.3fr_1fr_1fr_auto]">
            <Select label="Day" value={String(r.dayOfWeek)} disabled={off} onChange={(e) => update(r.key, { dayOfWeek: Number(e.target.value) })}
              options={DAY_NAMES.map((d, i) => ({ value: String(i + 1), label: d }))} />
            <Input label="Opens" type="time" value={r.opensAt} disabled={off} onChange={(e) => update(r.key, { opensAt: e.target.value })} />
            <Input label="Closes" type="time" value={r.closesAt} disabled={off} onChange={(e) => update(r.key, { closesAt: e.target.value })} />
            {off ? <span /> : (
              <Button variant="ghost" size="sm" aria-label={`Remove ${DAY_NAMES[r.dayOfWeek - 1]} ${r.opensAt || ""} window`}
                onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}>
                <TrashIcon size={16} />
              </Button>
            )}
            <div className="col-span-2 sm:col-span-4">
              <Checkbox label="Closes after midnight" checked={r.closesNextDay} disabled={off} onChange={(e) => update(r.key, { closesNextDay: e.target.checked })} />
            </div>
          </li>
        ))}
      </ul>
      {rows.length > 0 && closedDays.length > 0 ? (
        <p className="text-body-sm text-ink-soft">Closed on: <span className="font-semibold text-ink">{closedDays.join(", ")}</span> (no window for those days).</p>
      ) : null}
      {errors.form || errors.windows ? <FormError message={errors.form ?? errors.windows} /> : null}
      {off ? null : (
        <div>
          <Button variant="outline" size="sm" iconLeft={<PlusIcon size={16} />} disabled={rows.length >= 28}
            onClick={() => setRows((list) => [...list, { key: `h${hoursSeq++}`, dayOfWeek: list.length ? Math.min(7, list[list.length - 1].dayOfWeek + 1) : 1, opensAt: "", closesAt: "", closesNextDay: false }])}>
            Add opening window
          </Button>
        </div>
      )}
    </SectionCard>
  );
}

export function HoursSection(props: SectionProps) {
  // Two independent editors; the page is "dirty" when either is.
  const [dirty, setDirty] = useState({ restaurant: false, ordering: false });
  const { onDirty } = props;
  useEffect(() => { onDirty(dirty.restaurant || dirty.ordering); }, [dirty, onDirty]);
  const [setRestaurant] = useState(() => (d: boolean) => setDirty((s) => (s.restaurant === d ? s : { ...s, restaurant: d })));
  const [setOrdering] = useState(() => (d: boolean) => setDirty((s) => (s.ordering === d ? s : { ...s, ordering: d })));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2">
      <HoursEditor {...props} onDirty={setRestaurant} service="restaurant" title="Restaurant opening hours"
        description="Shown on the website. Add one window per sitting (for example lunch and dinner). A day without a window is closed." />
      <HoursEditor {...props} onDirty={setOrdering} service="ordering" title="Online ordering hours"
        description="When customers can place online orders. With no windows here, the online ordering switch alone decides." />
      <Card padding="md" className="flex flex-col gap-2 rounded-2xl shadow-sm xl:col-span-2">
        <h3 className="text-label font-semibold text-ink">Table booking and party hall hours</h3>
        <p className="text-body-sm text-ink-soft">
          These are kept with their own setup, so they are not changed here: {props.view.tableBooking.hoursWindows} table booking {props.view.tableBooking.hoursWindows === 1 ? "window" : "windows"} and {props.view.partyHall.slots} party hall {props.view.partyHall.slots === 1 ? "slot" : "slots"} are set.
          Open the Table booking or Party hall section to edit them.
        </p>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ ordering

export function OrderingSection({ view, onSaved, onDirty }: SectionProps) {
  const o = view.ordering;
  const initial = {
    acceptingOrders: o.acceptingOrders, selfPickupEnabled: o.selfPickupEnabled, driveInEnabled: o.driveInEnabled,
    defaultPrepTimeMinutes: o.defaultPrepTimeMinutes?.toString() ?? "", pickupSlotIntervalMinutes: o.pickupSlotIntervalMinutes?.toString() ?? "",
    maxScheduleDaysAhead: o.maxScheduleDaysAhead?.toString() ?? "", minOrderAmount: o.minOrderAmount ?? "",
  };
  const [form, setForm] = useState(initial);
  const { saving, errors, setErrors, run } = useSave(onSaved);
  const dirty = useDirty(form, initial, onDirty);
  const off = !view.canEdit;
  const set = <K extends keyof typeof initial>(key: K, value: (typeof initial)[K]) => setForm((f) => ({ ...f, [key]: value }));

  function save() {
    const e: Record<string, string> = {};
    const whole = (key: "defaultPrepTimeMinutes" | "pickupSlotIntervalMinutes" | "maxScheduleDaysAhead", min: number, max: number, unit: string) => {
      const t = form[key].trim();
      if (!t) return null;
      if (!/^\d+$/.test(t) || Number(t) < min || Number(t) > max) e[key] = `Enter a whole number of ${unit} between ${min} and ${max}`;
      return Number(t);
    };
    const prep = whole("defaultPrepTimeMinutes", 1, 600, "minutes");
    const slot = whole("pickupSlotIntervalMinutes", 5, 240, "minutes");
    const days = whole("maxScheduleDaysAhead", 0, 30, "days");
    if (form.minOrderAmount.trim() && !MONEY.test(form.minOrderAmount.trim())) e.minOrderAmount = "Enter an amount like 150 or 150.50";
    if (form.acceptingOrders && !form.selfPickupEnabled && !form.driveInEnabled) e.selfPickupEnabled = "Keep at least one pickup method on while online ordering is on";
    if (Object.keys(e).length) { setErrors(e); focusFirstProblem("#settings-section"); return; }
    void run(() => adminSettingsApi.saveOrdering(view.version, {
      acceptingOrders: form.acceptingOrders, selfPickupEnabled: form.selfPickupEnabled, driveInEnabled: form.driveInEnabled,
      defaultPrepTimeMinutes: prep, pickupSlotIntervalMinutes: slot, maxScheduleDaysAhead: days, minOrderAmount: form.minOrderAmount.trim(),
    }), "Ordering settings saved.");
  }

  return (
    <SectionCard title="Ordering" readOnly={off} description="Online ordering is for pickup only. Changes apply to new orders; orders already placed are not affected."
      footer={off ? undefined : <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => { setForm(initial); setErrors({}); }} />}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
      <div className={cn("flex flex-col gap-4 rounded-xl border p-4 transition-colors duration-200", form.acceptingOrders ? "border-brand-green/40 bg-brand-green-soft/40" : "border-line")}>
        <Toggle checked={form.acceptingOrders} onChange={(v) => set("acceptingOrders", v)} disabled={off} label="Accept online orders"
          description={form.acceptingOrders ? "Customers can place orders on the website" : "Turned off: customers see “Not accepting orders right now”"} />
        {form.acceptingOrders && !initial.acceptingOrders ? (
          <Alert tone="warning" size="sm">Saving this opens online ordering to customers. Check the menu, prices, hours and GST first.</Alert>
        ) : null}
      </div>
      <div className="flex flex-col gap-4 rounded-xl border border-line p-4">
        <Toggle checked={form.selfPickupEnabled} onChange={(v) => set("selfPickupEnabled", v)} disabled={off} label="Self pickup" description="Collect at the counter" />
        <Toggle checked={form.driveInEnabled} onChange={(v) => set("driveInEnabled", v)} disabled={off} label="Drive-in pickup" description="Staff bring orders to the car" />
        {errors.selfPickupEnabled ? <p role="alert" data-form-problem tabIndex={-1} className="text-caption text-error">{errors.selfPickupEnabled}</p> : null}
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-col">
            <span className="text-body-sm font-semibold text-ink">Delivery</span>
            <span className="text-caption text-muted">Home delivery is not available</span>
          </div>
          <Badge tone="neutral">Coming soon</Badge>
        </div>
      </div>
      </div>
      <FieldGroup title="Timing and limits" columns="sm:grid-cols-2">
        <Input label="Default preparation time" optional inputMode="numeric" maxLength={3} suffix="min" hint="Shown to customers at checkout"
          value={form.defaultPrepTimeMinutes} disabled={off} onChange={(e) => set("defaultPrepTimeMinutes", e.target.value)} error={errors.defaultPrepTimeMinutes} />
        <Input label="Pickup slot length" optional inputMode="numeric" maxLength={3} suffix="min" hint="Empty = no scheduled pickup, only “as soon as possible”"
          value={form.pickupSlotIntervalMinutes} disabled={off} onChange={(e) => set("pickupSlotIntervalMinutes", e.target.value)} error={errors.pickupSlotIntervalMinutes} />
        <Input label="Schedule ahead" optional inputMode="numeric" maxLength={2} suffix="days" hint="0 or empty = same day only"
          value={form.maxScheduleDaysAhead} disabled={off} onChange={(e) => set("maxScheduleDaysAhead", e.target.value)} error={errors.maxScheduleDaysAhead} />
        <Input label="Minimum order" optional inputMode="decimal" maxLength={11} prefix="₹"
          value={form.minOrderAmount} disabled={off} onChange={(e) => set("minOrderAmount", e.target.value)} error={errors.minOrderAmount} />
      </FieldGroup>
      </div>
      {errors.form || errors.acceptingOrders ? <FormError message={errors.form ?? errors.acceptingOrders} /> : null}
    </SectionCard>
  );
}

// ------------------------------------------------------------------ payments and tax

/** A way to pay: tinted green while enabled, plain while disabled, dashed and muted when it cannot be used at all. */
function MethodCard({ on, unavailable = false, children }: { on: boolean; unavailable?: boolean; children: ReactNode }) {
  return (
    <div className={cn(
      "flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors duration-200",
      unavailable ? "border-dashed border-line bg-cream/60" : on ? "border-brand-green/40 bg-brand-green-soft/40" : "border-line bg-white",
    )}>
      {children}
      <span><Badge tone={unavailable ? "neutral" : on ? "success" : "neutral"}>{unavailable ? "Unavailable" : on ? "Enabled" : "Disabled"}</Badge></span>
    </div>
  );
}

function PaymentSwitches({ view, onSaved, onDirty }: SectionProps) {
  const p = view.payments;
  const initial = { onlinePaymentEnabled: p.onlinePaymentEnabled, payAtPickupEnabled: p.payAtPickupEnabled };
  const [form, setForm] = useState(initial);
  const { saving, errors, setErrors, run } = useSave(onSaved);
  const dirty = useDirty(form, initial, onDirty);
  const off = !view.canEdit;
  const providerLine = !p.providerConfigured ? "No payment provider is configured on the server"
    : `${p.provider === "RAZORPAY" ? "Razorpay" : p.provider} · ${p.mode === "LIVE" ? "Live mode" : "Test mode"}`;
  return (
    <SectionCard title="Payments" readOnly={off}
      description="Which ways to pay customers are offered. Payment provider keys are server configuration: they are never shown here and cannot be changed from the browser."
      footer={off ? undefined : (
        <SaveBar dirty={dirty} saving={saving} onReset={() => { setForm(initial); setErrors({}); }}
          onSave={() => void run(() => adminSettingsApi.savePayments(view.version, form), "Payment settings saved.")} />
      )}>
      {/* One card per way to pay: its switch, and whether it is on. Cash on delivery cannot be switched on. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3" role="group" aria-label="Payment methods">
        <MethodCard on={form.onlinePaymentEnabled}>
          <Toggle checked={form.onlinePaymentEnabled} onChange={(v) => setForm((f) => ({ ...f, onlinePaymentEnabled: v }))} disabled={off}
            label="Pay online" description="UPI, cards and net banking through the payment provider" />
        </MethodCard>
        <MethodCard on={form.payAtPickupEnabled}>
          <Toggle checked={form.payAtPickupEnabled} onChange={(v) => setForm((f) => ({ ...f, payAtPickupEnabled: v }))} disabled={off}
            label="Pay at pickup" description="Cash or UPI at the counter" />
        </MethodCard>
        <MethodCard on={false} unavailable>
          <div className="flex flex-col">
            <span className="text-body-sm font-semibold text-ink">Cash on delivery</span>
            <span className="text-caption text-muted">Belongs to home delivery, which is not available</span>
          </div>
        </MethodCard>
      </div>
      {errors.payAtPickupEnabled ? <p role="alert" data-form-problem tabIndex={-1} className="text-caption text-error">{errors.payAtPickupEnabled}</p> : null}
      <dl className="flex flex-col gap-2.5 rounded-xl border border-line bg-cream px-4 py-3.5" aria-label="Payment provider status">
        <Row term="Payment provider">{providerLine}</Row>
        <Row term="Online payment at checkout">
          <Badge tone={p.onlinePaymentLive ? "success" : "neutral"}>{p.onlinePaymentLive ? "Available to customers" : "Not available"}</Badge>
        </Row>
        <Row term="Live payments"><Badge tone={p.mode === "LIVE" ? "warning" : "neutral"}>{p.livePaymentsApproved ? "Approved on the server" : "Not approved"}</Badge></Row>
      </dl>
      {p.providerConfigured && p.mode === "TEST" ? (
        <Alert tone="info" size="sm">Test mode: no real money moves. Going live needs the Owner&apos;s approval and a server configuration change.</Alert>
      ) : null}
      {errors.form ? <FormError message={errors.form} /> : null}
      <p className="text-caption text-muted">
        Payments, refunds and reconciliation are on the <Link href="/admin/payments" className="font-semibold text-brand-green hover:underline">Payments</Link> screen.
      </p>
    </SectionCard>
  );
}

function ChargesForm({ view, onSaved, onDirty }: SectionProps) {
  const c = view.charges;
  const initial = {
    taxRatePercent: c.taxRatePercent ?? "", pricesIncludeTax: c.pricesIncludeTax === null ? "" : c.pricesIncludeTax ? "yes" : "no",
    packagingChargeType: (c.packagingChargeType ?? "") as PackagingType | "", packagingChargeValue: c.packagingChargeValue ?? "",
  };
  const [form, setForm] = useState(initial);
  const { saving, errors, setErrors, run } = useSave(onSaved);
  const dirty = useDirty(form, initial, onDirty);
  const off = !view.canEdit;
  const charged = form.packagingChargeType === "FLAT_PER_ORDER" || form.packagingChargeType === "PER_ITEM";

  function save() {
    const e: Record<string, string> = {};
    const rate = form.taxRatePercent.trim();
    if (rate && (!/^\d{1,3}(\.\d{1,2})?$/.test(rate) || Number(rate) > 100)) e.taxRatePercent = "Enter a rate between 0 and 100, like 5 or 12.5";
    if (rate && !form.pricesIncludeTax) e.pricesIncludeTax = "Say whether menu prices already include GST";
    if (charged && !MONEY.test(form.packagingChargeValue.trim())) e.packagingChargeValue = "Enter the packaging charge, like 10 or 10.50";
    if (Object.keys(e).length) { setErrors(e); focusFirstProblem("#settings-section"); return; }
    void run(() => adminSettingsApi.saveCharges(view.version, {
      taxRatePercent: rate, pricesIncludeTax: rate ? form.pricesIncludeTax === "yes" : null,
      packagingChargeType: form.packagingChargeType, packagingChargeValue: charged ? form.packagingChargeValue.trim() : "",
    }), "GST and charges saved.");
  }

  return (
    <SectionCard title="GST and charges" readOnly={off} description="Applied by the server to every new order. Empty GST means no tax line is added."
      footer={off ? undefined : <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => { setForm(initial); setErrors({}); }} />}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-4 sm:grid-cols-2">
        <Input label="GST rate" optional inputMode="decimal" maxLength={6} suffix="%" hint="Applied to the order subtotal"
          value={form.taxRatePercent} disabled={off} onChange={(e) => setForm((f) => ({ ...f, taxRatePercent: e.target.value }))} error={errors.taxRatePercent} />
        <Select label="Packaging charge" value={form.packagingChargeType} disabled={off} placeholder="Not set"
          onChange={(e) => setForm((f) => ({ ...f, packagingChargeType: e.target.value as PackagingType | "" }))}
          options={[{ value: "NONE", label: "No packaging charge" }, { value: "FLAT_PER_ORDER", label: "Fixed amount per order" }, { value: "PER_ITEM", label: "Amount per item" }]} />
      </div>
      {form.taxRatePercent.trim() ? (
        <RadioGroup legend="Menu prices" name="pricesIncludeTax" value={form.pricesIncludeTax || null} error={errors.pricesIncludeTax}
          onChange={(v) => setForm((f) => ({ ...f, pricesIncludeTax: v }))}
          options={[
            { value: "no", label: "GST is added on top", description: "The bill shows GST as a separate line", disabled: off },
            { value: "yes", label: "Prices already include GST", description: "Nothing is added; the bill shows the GST contained in the price", disabled: off },
          ]} />
      ) : null}
      {charged ? (
        <div className="sm:w-1/2">
          <Input label={form.packagingChargeType === "PER_ITEM" ? "Charge per item" : "Charge per order"} required inputMode="decimal" maxLength={11} prefix="₹"
            value={form.packagingChargeValue} disabled={off} onChange={(e) => setForm((f) => ({ ...f, packagingChargeValue: e.target.value }))} error={errors.packagingChargeValue} />
        </div>
      ) : null}
      {errors.form ? <FormError message={errors.form} /> : null}
    </SectionCard>
  );
}

export function PaymentsSection(props: SectionProps) {
  const [dirty, setDirty] = useState({ payments: false, charges: false });
  const { onDirty } = props;
  useEffect(() => { onDirty(dirty.payments || dirty.charges); }, [dirty, onDirty]);
  const [setPayments] = useState(() => (d: boolean) => setDirty((s) => (s.payments === d ? s : { ...s, payments: d })));
  const [setCharges] = useState(() => (d: boolean) => setDirty((s) => (s.charges === d ? s : { ...s, charges: d })));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <PaymentSwitches {...props} onDirty={setPayments} />
      <ChargesForm {...props} onDirty={setCharges} />
    </div>
  );
}

// ------------------------------------------------------------------ table booking and party hall (summaries of the existing setup)

function Readiness({ open, missing, openLabel, closedLabel }: { open: boolean; missing: string[]; openLabel: string; closedLabel: string }) {
  return (
    <div className={cn("flex flex-col gap-2 rounded-xl border p-4", open ? "border-brand-green/40 bg-brand-green-soft/40" : "border-line bg-cream")}>
      <p className="flex items-start gap-2 text-body-sm font-semibold text-ink">
        <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", open ? "bg-success" : "bg-brand-gold-deep")} />
        {open ? openLabel : closedLabel}
      </p>
      {missing.length ? (
        <ul className="list-disc pl-5 text-body-sm text-ink-soft">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
      ) : null}
    </div>
  );
}

export function TableBookingSection({ view, onOpenSetup }: { view: SettingsView; onOpenSetup: () => void }) {
  const b = view.tableBooking;
  return (
    <SectionCard title="Table booking"
      description="Booking rules, booking hours and tables are managed in the booking setup. Nothing is changed until you save there."
      footer={<>
        <Button variant="secondary" onClick={onOpenSetup}>{view.canEdit ? "Open booking setup" : "View booking setup"}</Button>
        <ButtonLink href="/admin/bookings" variant="ghost">Go to table bookings</ButtonLink>
      </>}>
      <Readiness open={b.openToCustomers} missing={b.missing} openLabel="Online booking is open to customers" closedLabel="Online booking is not open to customers" />
      <dl className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        <Tile term="Online table booking switch">{b.enabled ? "On" : "Off"}</Tile>
        <Tile term="Slot length">{unset(b.durationMinutes, " min")}</Tile>
        <Tile term="Max guests per booking">{unset(b.maxGuests)}</Tile>
        <Tile term="Approval needed above">{unset(b.approvalAboveGuests, " guests")}</Tile>
        <Tile term="Bookings open">{unset(b.advanceDays, " days ahead")}</Tile>
        <Tile term="Tables">{b.tables}</Tile>
        <Tile term="Booking hours">{b.hoursWindows} {b.hoursWindows === 1 ? "window" : "windows"}</Tile>
      </dl>
    </SectionCard>
  );
}

export function PartyHallSection({ view, onOpenSetup }: { view: SettingsView; onOpenSetup: () => void }) {
  const h = view.partyHall;
  return (
    <SectionCard title="Party hall"
      description="Hall details, capacity, time slots, packages, advance and hold rules are managed in the hall setup."
      footer={<>
        <Button variant="secondary" onClick={onOpenSetup}>{view.canEdit ? "Open hall setup" : "View hall setup"}</Button>
        <ButtonLink href="/admin/party-hall" variant="ghost">Go to party hall</ButtonLink>
      </>}>
      <Readiness open={h.openToCustomers} missing={h.missing} openLabel="Enquiries are open to customers" closedLabel="Enquiries are not open to customers" />
      <dl className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Tile term="Hall">{unset(h.hallName)}</Tile>
        <Tile term="Capacity">{h.maxGuests === null ? unset(null) : `${h.minGuests ?? 1}–${h.maxGuests} guests`}</Tile>
        <Tile term="Time slots">{h.slots}</Tile>
        <Tile term="Packages">{h.packages}</Tile>
        <Tile term="Advance">{h.advanceValue === null ? unset(null) : h.advanceType === "PERCENT" ? `${Number(h.advanceValue)}% of the quotation` : `₹${h.advanceValue}`}</Tile>
        <Tile term="Date hold after a quotation">{unset(h.holdHours, " hours")}</Tile>
      </dl>
    </SectionCard>
  );
}

// ------------------------------------------------------------------ policies

export function PoliciesSection({ view, onSaved, onDirty }: SectionProps) {
  const initial = { refundPolicy: view.policies.refundPolicy ?? "", termsText: view.policies.termsText ?? "", privacyPolicy: view.policies.privacyPolicy ?? "" };
  const [form, setForm] = useState(initial);
  const { saving, errors, setErrors, run } = useSave(onSaved);
  const dirty = useDirty(form, initial, onDirty);
  const off = !view.canEdit;
  const fields: { key: keyof typeof initial; label: string; page: string }[] = [
    { key: "refundPolicy", label: "Refund policy", page: "/refund-policy" },
    { key: "termsText", label: "Terms and conditions", page: "/terms" },
    { key: "privacyPolicy", label: "Privacy policy", page: "/privacy" },
  ];
  return (
    <SectionCard title="Policies" readOnly={off}
      description="Shown on the website's policy pages. An empty policy shows “to be published” to customers; nothing is written for you."
      footer={off ? undefined : (
        <SaveBar dirty={dirty} saving={saving} onReset={() => { setForm(initial); setErrors({}); }}
          onSave={() => void run(() => adminSettingsApi.savePolicies(view.version, form), "Policies saved.")} />
      )}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-3">
        {fields.map((f) => (
          <Textarea key={f.key} label={f.label} optional rows={10} maxLength={20000} value={form[f.key]} disabled={off} error={errors[f.key]}
            hint={`Shown at ${f.page}`} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} />
        ))}
      </div>
      {errors.form ? <FormError message={errors.form} /> : null}
    </SectionCard>
  );
}

// ------------------------------------------------------------------ notification channels (status only)

export function ChannelsCard({ view }: { view: SettingsView }) {
  const c = view.channels;
  const row = (label: string, on: boolean, note: string) => (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-xl border border-line px-4 py-3">
      <div className="flex flex-col">
        <span className="text-body-sm font-semibold text-ink">{label}</span>
        <span className="text-caption text-muted">{note}</span>
      </div>
      <Badge tone={on ? "success" : "neutral"}>{on ? "On" : "Not configured"}</Badge>
    </div>
  );
  return (
    <SectionCard title="Delivery channels" description="Where notifications can be sent. A channel works only once an approved provider is configured on the server.">
      {row("In-app notifications", c.inApp, "The bell in the admin header, for staff")}
      {row("SMS", c.sms, c.smsProvider === "DEVELOPMENT" ? "Development mode: messages are written to the server log, not sent" : "No SMS provider has been chosen")}
      {row("Email", c.email, "No email provider has been chosen")}
      {row("WhatsApp", c.whatsapp, "No WhatsApp Business provider has been chosen")}
      <p className="text-caption text-muted">
        Choosing a paid SMS, email or WhatsApp provider is the Owner&apos;s decision. Until then, customers are contacted by phone
        {view.profile.phone ? ` (${formatIndianPhone(view.profile.phone)})` : ""} and staff alerts stay in the app.
      </p>
    </SectionCard>
  );
}
