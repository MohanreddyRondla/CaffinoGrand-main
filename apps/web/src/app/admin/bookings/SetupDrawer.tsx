"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox, Toggle } from "@/components/ui/Choice";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { focusFirstProblem } from "@/lib/focus";
import { staffBookingApi, type BookingSettings, type BookingSetup, type HoursWindow, type RestaurantTable, type TableInput } from "@/lib/bookings";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

type NumField = Exclude<keyof BookingSettings, "enabled" | "cancellationPolicy">;
const RULES: { key: NumField; label: string; hint: string; required: boolean; suffix: string }[] = [
  { key: "durationMinutes", label: "Slot length", hint: "How long a table is booked for; slots start this far apart", required: true, suffix: "min" },
  { key: "turnoverBufferMinutes", label: "Turnover time", hint: "Time to reset a table after a booking (can be 0)", required: true, suffix: "min" },
  { key: "advanceDays", label: "Bookings open", hint: "Days ahead customers can book (0 = today only)", required: true, suffix: "days" },
  { key: "maxGuests", label: "Max guests per booking", hint: "Larger groups go to Party Hall", required: true, suffix: "guests" },
  { key: "approvalAboveGuests", label: "Approval needed above", hint: "Optional. Bookings above this size wait for approval", required: false, suffix: "guests" },
  { key: "gracePeriodMinutes", label: "No-show grace period", hint: "Optional. Minutes after the start before a no-show can be marked", required: false, suffix: "min" },
  { key: "cancellationCutoffMinutes", label: "Online cancellation until", hint: "Optional. Minutes before the booking; empty = customers call to cancel", required: false, suffix: "min before" },
];

type RuleText = Record<NumField, string>;
const emptyTable: TableInput = { code: "", seatingArea: "", minCapacity: 1, maxCapacity: 2, combinable: false, active: true, sortOrder: 0 };

/**
 * Booking setup: what online booking still needs, the booking rules and hours (owner:
 * settings.manage) and the tables (owner and manager: tables.manage). Nothing is pre-filled: empty
 * means "not set", and online booking stays closed until the required values exist.
 *
 * The tables here are the only tables customers can book: there is no other list. They are offered on the
 * Book a Table page as soon as online booking is open, which needs the four required rules, booking hours and
 * at least one active table. While something is missing the drawer says exactly what, at the top and again
 * beside the tables, so tables are never added without it being clear why customers do not see them yet.
 */
export function SetupDrawer({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [setup, setSetup] = useState<BookingSetup | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((s: BookingSetup) => { setSetup(s); setError(null); }, []);

  useEffect(() => {
    if (!open) return;
    staffBookingApi.setup().then(apply, (e: ApiError) => setError(e.message));
  }, [open, apply]);

  const saved = (s: BookingSetup, message: string) => {
    apply(s);
    // Saying only "saved" would hide that customers still cannot book: add what is left to do.
    toast.show(s.open || s.missing.length === 0 ? message : `${message} Online booking is still closed: ${s.missing.length} more ${s.missing.length === 1 ? "thing" : "things"} to set (see the top of this panel).`, "success");
    onChanged();
  };

  return (
    <Drawer open={open} onClose={onClose} title="Booking setup" width={640}>
      {error ? <p role="alert" className="rounded-md bg-error-bg px-4 py-3 text-body-sm">{error}</p> : null}
      {!setup ? (
        <div className="flex flex-col gap-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-lg bg-cream" />)}</div>
      ) : (
        <div className="flex flex-col gap-6">
          <div role="status" className={cn("flex flex-col gap-2 rounded-xl border p-4", setup.open ? "border-brand-green/40 bg-brand-green-soft/40" : "border-brand-gold bg-brand-gold-soft")}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body font-semibold text-ink">Online booking</span>
              <Badge tone={setup.open ? "success" : "warning"}>{setup.open ? "Open to customers" : "Not open yet"}</Badge>
            </div>
            {setup.open ? (
              <p className="text-body-sm text-ink-soft">Customers can book online. Available times follow the hours, tables and rules below, and changes apply to the next customer request.</p>
            ) : !setup.settings.enabled && setup.missing.length === 0 ? (
              <p className="text-body-sm text-ink">Everything is set up, but online booking is switched off. Switch it on in Booking rules to open it.</p>
            ) : (
              <>
                <p className="text-body-sm text-ink">
                  <strong>Customers cannot book a table yet.</strong> The Book a Table page stays closed, and your tables are not offered, until everything below is set:
                </p>
                <ul className="list-disc pl-5 text-body-sm text-ink">{setup.missing.map((m) => <li key={m.code}>{m.message}</li>)}</ul>
              </>
            )}
          </div>
          <RulesForm key={JSON.stringify(setup.settings)} setup={setup} onSaved={(s) => saved(s, "Booking rules saved.")} />
          <HoursForm key={JSON.stringify(setup.hours)} setup={setup} onSaved={(s) => saved(s, "Booking hours saved.")} />
          <TablesForm setup={setup} onSaved={(s, m) => saved(s, m)} />
        </div>
      )}
    </Drawer>
  );
}

function Section({ title, subtitle, children, readOnly }: { title: string; subtitle?: string; children: ReactNode; readOnly?: string }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-5">
      <div>
        <h3 className="text-h4 font-semibold text-ink">{title}</h3>
        {subtitle ? <p className="text-body-sm text-ink-soft">{subtitle}</p> : null}
        {readOnly ? <p className="mt-1 text-caption text-muted">{readOnly}</p> : null}
      </div>
      {children}
    </section>
  );
}

function RulesForm({ setup, onSaved }: { setup: BookingSetup; onSaved: (s: BookingSetup) => void }) {
  const toText = (s: BookingSettings) => Object.fromEntries(RULES.map((r) => [r.key, s[r.key] == null ? "" : String(s[r.key])])) as RuleText;
  const [enabled, setEnabled] = useState(setup.settings.enabled);
  const [values, setValues] = useState<RuleText>(toText(setup.settings));
  const [policy, setPolicy] = useState(setup.settings.cancellationPolicy ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const disabled = !setup.canEditSettings;

  const save = async () => {
    const e: Record<string, string> = {};
    const parsed = {} as Record<NumField, number | null>;
    for (const r of RULES) {
      const t = values[r.key].trim();
      if (!t) { parsed[r.key] = null; continue; }
      const n = Number(t);
      if (!Number.isInteger(n) || n < 0) e[r.key] = "Enter a whole number";
      parsed[r.key] = n;
    }
    setErrors(e);
    if (Object.keys(e).length) { focusFirstProblem("dialog[open]"); return; }
    setSaving(true);
    try {
      onSaved(await staffBookingApi.saveSettings({ enabled, ...parsed, cancellationPolicy: policy.trim() || null }));
    } catch (err) {
      const a = err as ApiError;
      setErrors(a.fields?.length ? Object.fromEntries(a.fields.map((f) => [f.field, f.message])) : { form: a.message });
      focusFirstProblem("dialog[open]");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Booking rules" subtitle="Leave a field empty if it has not been decided."
      readOnly={disabled ? "Only the owner can change these (settings permission)." : undefined}>
      <Toggle checked={enabled} onChange={setEnabled} label="Online table booking" description="Switch off to stop new online bookings" disabled={disabled} />
      <div className="grid gap-4 sm:grid-cols-2">
        {RULES.map((r) => (
          <Input key={r.key} label={r.label} hint={r.hint} value={values[r.key]} inputMode="numeric" suffix={r.suffix} disabled={disabled}
            onChange={(e) => setValues((v) => ({ ...v, [r.key]: e.target.value }))} error={errors[r.key]} optional={!r.required} />
        ))}
      </div>
      <Textarea label="Cancellation policy" value={policy} onChange={(e) => setPolicy(e.target.value)} maxLength={2000} rows={3} disabled={disabled}
        hint="Shown to customers on the booking pages" optional />
      {errors.form ? <p role="alert" className="text-body-sm text-error">{errors.form}</p> : null}
      {!disabled ? <div><Button variant="secondary" loading={saving} onClick={save}>Save rules</Button></div> : null}
    </Section>
  );
}

function HoursForm({ setup, onSaved }: { setup: BookingSetup; onSaved: (s: BookingSetup) => void }) {
  const [rows, setRows] = useState<HoursWindow[]>(setup.hours.map((h) => ({ ...h, opensAt: h.opensAt.slice(0, 5), closesAt: h.closesAt.slice(0, 5) })));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const disabled = !setup.canEditSettings;
  const update = (i: number, patch: Partial<HoursWindow>) => setRows((r) => r.map((w, j) => (j === i ? { ...w, ...patch } : w)));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onSaved(await staffBookingApi.saveHours(rows));
    } catch (e) {
      const a = e as ApiError;
      setError(a.fields?.[0]?.message ?? a.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Booking hours" subtitle="When tables can be booked. Add a window per service (e.g. lunch and dinner)."
      readOnly={disabled ? "Only the owner can change booking hours." : undefined}>
      {rows.length === 0 ? <p className="text-body-sm text-ink-soft">No booking hours yet.</p> : null}
      <ul className="flex flex-col gap-3">
        {rows.map((w, i) => (
          <li key={i} className="grid grid-cols-2 items-end gap-3 rounded-lg border border-line p-3 sm:grid-cols-[1.3fr_1fr_1fr_auto]">
            <Select label="Day" value={String(w.dayOfWeek)} disabled={disabled} onChange={(e) => update(i, { dayOfWeek: Number(e.target.value) })}
              options={DAYS.map((d, k) => ({ value: String(k + 1), label: d }))} />
            <Input label="Opens" type="time" value={w.opensAt} disabled={disabled} onChange={(e) => update(i, { opensAt: e.target.value })} />
            <Input label="Closes" type="time" value={w.closesAt} disabled={disabled} onChange={(e) => update(i, { closesAt: e.target.value })} />
            {!disabled ? (
              <Button variant="ghost" size="sm" aria-label={`Remove ${DAYS[w.dayOfWeek - 1]} window`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
                <TrashIcon size={16} />
              </Button>
            ) : <span />}
            <div className="col-span-2 sm:col-span-4">
              <Checkbox label="Closes after midnight" checked={w.closesNextDay} disabled={disabled} onChange={(e) => update(i, { closesNextDay: e.target.checked })} />
            </div>
          </li>
        ))}
      </ul>
      {error ? <p role="alert" className="text-body-sm text-error">{error}</p> : null}
      {!disabled ? (
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" size="sm" iconLeft={<PlusIcon size={16} />}
            onClick={() => setRows((r) => [...r, { dayOfWeek: r.length ? Math.min(7, r[r.length - 1].dayOfWeek + 1) : 1, opensAt: "", closesAt: "", closesNextDay: false }])}>
            Add window
          </Button>
          <Button variant="secondary" loading={saving} disabled={rows.some((w) => !w.opensAt || !w.closesAt)} onClick={save}>Save hours</Button>
        </div>
      ) : null}
    </Section>
  );
}

function TablesForm({ setup, onSaved }: { setup: BookingSetup; onSaved: (s: BookingSetup, message: string) => void }) {
  const [editing, setEditing] = useState<RestaurantTable | null>(null);
  const [form, setForm] = useState<TableInput>(emptyTable);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<RestaurantTable | null>(null);
  const [deleting, setDeleting] = useState(false);
  const disabled = !setup.canEditTables;
  const active = setup.tables.filter((t) => t.active);
  const largest = active.reduce((m, t) => Math.max(m, t.maxCapacity), 0);

  const remove = async () => {
    if (!removing) return;
    setDeleting(true);
    try {
      const s = await staffBookingApi.deleteTable(removing.id);
      if (editing?.id === removing.id) { setEditing(null); setForm({ ...emptyTable, sortOrder: s.tables.length + 1 }); }
      onSaved(s, `Table ${removing.code} deleted.`);
      setErrors({});
    } catch (e) {
      // A table that bookings have used cannot be deleted: the server explains, and says to switch it off instead.
      setErrors({ form: (e as ApiError).message });
    } finally {
      setDeleting(false);
      setRemoving(null);
    }
  };

  const edit = (t: RestaurantTable | null) => {
    setEditing(t);
    setErrors({});
    setForm(t ? { code: t.code, seatingArea: t.seatingArea ?? "", minCapacity: t.minCapacity, maxCapacity: t.maxCapacity, combinable: t.combinable, active: t.active, sortOrder: t.sortOrder }
      : { ...emptyTable, sortOrder: setup.tables.length + 1 });
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...form, seatingArea: form.seatingArea?.trim() || null };
      const s = editing ? await staffBookingApi.updateTable(editing.id, body) : await staffBookingApi.addTable(body);
      onSaved(s, editing ? `Table ${body.code.toUpperCase()} updated.` : `Table ${body.code.toUpperCase()} added.`);
      setEditing(null);
      setForm({ ...emptyTable, sortOrder: s.tables.length + 1 });
    } catch (e) {
      const a = e as ApiError;
      setErrors(a.fields?.length ? Object.fromEntries(a.fields.map((f) => [f.field, f.message])) : { form: a.message });
      focusFirstProblem("dialog[open]");
    } finally {
      setSaving(false);
    }
  };

  const num = (v: string) => (v === "" ? 0 : Number.parseInt(v, 10) || 0);
  return (
    <Section title="Tables" subtitle="Seats per table, seating area, and whether a table can be joined with others for larger groups."
      readOnly={disabled ? "You can view the tables but not change them." : undefined}>
      {/* What customers can be offered right now, from these tables. */}
      <p className="text-body-sm text-ink" aria-live="polite">
        {setup.tables.length === 0 ? "No tables yet. Add at least one for online booking to open." : (
          <>
            <strong>{active.length} of {setup.tables.length} {setup.tables.length === 1 ? "table is" : "tables are"} active</strong>
            {active.length > 0 ? `; the largest seats ${largest}.` : ". Switch one on for online booking to open."}
            {" "}{setup.open ? "Customers are offered these tables now." : active.length > 0 ? "They will be offered to customers once online booking is open (see the top of this panel)." : ""}
          </>
        )}
      </p>
      {setup.tables.length === 0 ? null : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {setup.tables.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-body-sm">
              <span className="flex flex-col">
                <span className="font-semibold text-ink">{t.code}{t.seatingArea ? ` · ${t.seatingArea}` : ""}</span>
                <span className="text-caption text-muted">
                  {t.minCapacity === t.maxCapacity ? `${t.maxCapacity} seats` : `${t.minCapacity}–${t.maxCapacity} guests`}{t.combinable ? " · joinable" : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={t.active ? "success" : "neutral"}>{t.active ? "Active" : "Off"}</Badge>
                {!disabled ? <Button size="sm" variant="ghost" onClick={() => edit(t)}>Edit</Button> : null}
                {!disabled ? (
                  <Button size="sm" variant="ghost" aria-label={`Delete table ${t.code}`} onClick={() => setRemoving(t)}><TrashIcon size={16} /></Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!disabled ? (
        <div className="flex flex-col gap-4 rounded-lg border border-dashed border-line p-4">
          <h4 className="text-label font-semibold text-ink">{editing ? `Edit table ${editing.code}` : "Add a table"}</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Table code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} maxLength={20} placeholder="e.g. T1" error={errors.code} required />
            <Input label="Seating area" value={form.seatingArea ?? ""} onChange={(e) => setForm({ ...form, seatingArea: e.target.value })} maxLength={60}
              hint="Shown to customers as a seating preference" error={errors.seatingArea} optional />
            <Input label="Minimum guests" type="number" min={1} value={String(form.minCapacity)} onChange={(e) => setForm({ ...form, minCapacity: num(e.target.value) })} error={errors.minCapacity} required />
            <Input label="Seats (maximum guests)" type="number" min={1} value={String(form.maxCapacity)} onChange={(e) => setForm({ ...form, maxCapacity: num(e.target.value) })} error={errors.maxCapacity} required />
            <Input label="Display order" type="number" min={0} value={String(form.sortOrder)} onChange={(e) => setForm({ ...form, sortOrder: num(e.target.value) })} />
          </div>
          <Checkbox label="Can be joined with other tables in the same area" checked={form.combinable} onChange={(e) => setForm({ ...form, combinable: e.target.checked })} />
          <Checkbox label="Active (available for bookings)" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          {errors.form ? <p role="alert" className="text-body-sm text-error">{errors.form}</p> : null}
          <div className="flex gap-3">
            {editing ? <Button variant="outline" onClick={() => edit(null)}>Cancel edit</Button> : null}
            <Button variant="secondary" loading={saving} disabled={!form.code.trim()} onClick={save}>{editing ? "Save table" : "Add table"}</Button>
          </div>
        </div>
      ) : null}
      <ConfirmDialog open={removing !== null} tone="danger" title={`Delete table ${removing?.code ?? ""}?`}
        description="It will no longer be offered to customers. A table that has already been used for a booking cannot be deleted; switch it off instead."
        confirmLabel={deleting ? "Deleting…" : "Delete table"} cancelLabel="Keep table" onConfirm={() => void remove()} onCancel={() => setRemoving(null)} />
    </Section>
  );
}
