"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Choice";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";
import { formatInr } from "@/lib/format";
import { staffHallApi, type HallPackage, type HallSetup, type PackageInput, type WeeklySlot } from "@/lib/party-hall";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Errors = Record<string, string>;
const num = (s: string) => (s.trim() === "" ? null : Number(s));
const text = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const fieldErrors = (e: unknown): Errors => {
  const a = e as ApiError;
  return a.fields?.length ? Object.fromEntries(a.fields.map((f) => [f.field, f.message])) : { form: a.message };
};

/**
 * Hall setup: capacity, pricing, slots (opening windows), advance rule, notice, hold length,
 * cancellation policy and packages. Only the owner (settings.manage) can change anything; everyone
 * else sees it read-only. Empty means "not set"; nothing is pre-filled.
 */
export function HallSetupDrawer({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [setup, setSetup] = useState<HallSetup | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    staffHallApi.setup().then((s) => { setSetup(s); setError(null); }, (e: ApiError) => setError(e.message));
  }, [open]);

  const saved = useCallback((s: HallSetup, message: string) => {
    setSetup(s);
    toast.show(message, "success");
    onChanged();
  }, [onChanged, toast]);

  return (
    <Drawer open={open} onClose={onClose} title="Hall setup" width={640}>
      {error ? <p role="alert" className="rounded-md bg-error-bg px-4 py-3 text-body-sm">{error}</p> : null}
      {!setup ? <div className="h-64 animate-pulse rounded-lg bg-cream" aria-busy="true" /> : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2 rounded-lg bg-cream p-4">
            <div className="flex items-center gap-2">
              <span className="text-body font-semibold text-ink">Online enquiries</span>
              <Badge tone={setup.open ? "success" : "warning"}>{setup.open ? "Open to customers" : "Not open yet"}</Badge>
            </div>
            {setup.missing.length ? <ul className="list-disc pl-5 text-body-sm text-ink-soft">{setup.missing.map((m) => <li key={m.code}>{m.message}</li>)}</ul> : null}
            {!setup.canEdit ? <p className="text-caption text-muted">Only the owner can change the hall setup.</p> : null}
          </div>
          <HallForm key={`hall-${JSON.stringify(setup.hall)}`} setup={setup} onSaved={(s) => saved(s, "Hall details saved.")} />
          <SlotsForm key={`slots-${JSON.stringify(setup.hours)}`} setup={setup} onSaved={(s) => saved(s, "Slots saved.")} />
          <RulesForm key={`rules-${JSON.stringify(setup.rules)}`} setup={setup} onSaved={(s) => saved(s, "Rules saved.")} />
          <PackagesForm setup={setup} onSaved={saved} />
        </div>
      )}
    </Drawer>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-5">
      <div>
        <h3 className="text-h4 font-semibold text-ink">{title}</h3>
        {subtitle ? <p className="text-body-sm text-ink-soft">{subtitle}</p> : null}
      </div>
      {children}
    </section>
  );
}

function HallForm({ setup, onSaved }: { setup: HallSetup; onSaved: (s: HallSetup) => void }) {
  const h = setup.hall;
  const [f, setF] = useState({ description: text(h.description), minGuests: text(h.minGuests), maxGuests: text(h.maxGuests), basePrice: text(h.basePrice), pricePerPerson: text(h.pricePerPerson) });
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const d = !setup.canEdit;
  const save = async () => {
    setSaving(true);
    try {
      onSaved(await staffHallApi.saveHall({ description: f.description.trim() || null, minGuests: num(f.minGuests), maxGuests: num(f.maxGuests),
        basePrice: f.basePrice.trim() || null, pricePerPerson: f.pricePerPerson.trim() || null }));
      setErrors({});
    } catch (e) { setErrors(fieldErrors(e)); focusFirstProblem("dialog[open]"); } finally { setSaving(false); }
  };
  return (
    <Section title={setup.hallName} subtitle="Capacity is required before customers can send enquiries.">
      <Textarea label="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} maxLength={4000} disabled={d} optional />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Maximum guests (capacity)" inputMode="numeric" value={f.maxGuests} onChange={(e) => setF({ ...f, maxGuests: e.target.value })} disabled={d} error={errors.maxGuests} required />
        <Input label="Minimum guests" inputMode="numeric" value={f.minGuests} onChange={(e) => setF({ ...f, minGuests: e.target.value })} disabled={d} error={errors.minGuests} optional />
        <Input label="Base price" prefix="₹" inputMode="decimal" value={f.basePrice} onChange={(e) => setF({ ...f, basePrice: e.target.value })} disabled={d} hint="For staff when quoting" error={errors.basePrice} optional />
        <Input label="Price per person" prefix="₹" inputMode="decimal" value={f.pricePerPerson} onChange={(e) => setF({ ...f, pricePerPerson: e.target.value })} disabled={d} hint="For staff when quoting" error={errors.pricePerPerson} optional />
      </div>
      {errors.form ? <p role="alert" className="text-body-sm text-error">{errors.form}</p> : null}
      {!d ? <div><Button variant="secondary" loading={saving} onClick={save}>Save hall</Button></div> : null}
    </Section>
  );
}

function SlotsForm({ setup, onSaved }: { setup: HallSetup; onSaved: (s: HallSetup) => void }) {
  const [rows, setRows] = useState<WeeklySlot[]>(setup.hours.map((w) => ({ ...w, opensAt: w.opensAt.slice(0, 5), closesAt: w.closesAt.slice(0, 5) })));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const d = !setup.canEdit;
  const update = (i: number, p: Partial<WeeklySlot>) => setRows((r) => r.map((w, j) => (j === i ? { ...w, ...p } : w)));
  const save = async () => {
    setSaving(true);
    setError(null);
    try { onSaved(await staffHallApi.saveSlots(rows)); } catch (e) { const x = fieldErrors(e); setError(Object.values(x)[0] ?? null); } finally { setSaving(false); }
  };
  return (
    <Section title="Time slots" subtitle="Each opening window is one bookable slot (for example lunch and dinner).">
      {rows.length === 0 ? <p className="text-body-sm text-ink-soft">No slots yet.</p> : null}
      <ul className="flex flex-col gap-3">
        {rows.map((w, i) => (
          <li key={i} className="grid grid-cols-2 items-end gap-3 rounded-lg border border-line p-3 sm:grid-cols-[1.3fr_1fr_1fr_auto]">
            <Select label="Day" value={String(w.dayOfWeek)} disabled={d} onChange={(e) => update(i, { dayOfWeek: Number(e.target.value) })} options={DAYS.map((x, k) => ({ value: String(k + 1), label: x }))} />
            <Input label="Starts" type="time" value={w.opensAt} disabled={d} onChange={(e) => update(i, { opensAt: e.target.value })} />
            <Input label="Ends" type="time" value={w.closesAt} disabled={d} onChange={(e) => update(i, { closesAt: e.target.value })} />
            {!d ? <Button variant="ghost" size="sm" aria-label={`Remove ${DAYS[w.dayOfWeek - 1]} slot`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}><TrashIcon size={16} /></Button> : <span />}
            <div className="col-span-2 sm:col-span-4"><Checkbox label="Ends after midnight" checked={w.closesNextDay} disabled={d} onChange={(e) => update(i, { closesNextDay: e.target.checked })} /></div>
          </li>
        ))}
      </ul>
      {error ? <p role="alert" className="text-body-sm text-error">{error}</p> : null}
      {!d ? (
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" size="sm" iconLeft={<PlusIcon size={16} />} onClick={() => setRows((r) => [...r, { dayOfWeek: r.length ? Math.min(7, r[r.length - 1].dayOfWeek + 1) : 1, opensAt: "", closesAt: "", closesNextDay: false }])}>Add slot</Button>
          <Button variant="secondary" loading={saving} disabled={rows.some((w) => !w.opensAt || !w.closesAt)} onClick={save}>Save slots</Button>
        </div>
      ) : null}
    </Section>
  );
}

function RulesForm({ setup, onSaved }: { setup: HallSetup; onSaved: (s: HallSetup) => void }) {
  const r = setup.rules;
  const [f, setF] = useState({ advanceType: r.advanceType ?? "", advanceValue: text(r.advanceValue), minNoticeDays: text(r.minNoticeDays), holdHours: text(r.holdHours), cancellationPolicy: text(r.cancellationPolicy) });
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const d = !setup.canEdit;
  const save = async () => {
    setSaving(true);
    try {
      onSaved(await staffHallApi.saveRules({ advanceType: (f.advanceType || null) as HallSetup["rules"]["advanceType"], advanceValue: f.advanceValue.trim() || null,
        minNoticeDays: num(f.minNoticeDays), holdHours: num(f.holdHours), cancellationPolicy: f.cancellationPolicy.trim() || null }));
      setErrors({});
    } catch (e) { setErrors(fieldErrors(e)); focusFirstProblem("dialog[open]"); } finally { setSaving(false); }
  };
  return (
    <Section title="Rules" subtitle="Leave a field empty if it has not been decided.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Advance rule" value={f.advanceType} onChange={(e) => setF({ ...f, advanceType: e.target.value })} disabled={d} placeholder="Not set"
          options={[{ value: "PERCENT", label: "Percentage of the quote" }, { value: "FIXED", label: "Fixed amount" }]} optional />
        <Input label={f.advanceType === "PERCENT" ? "Advance (%)" : "Advance (₹)"} inputMode="decimal" value={f.advanceValue} onChange={(e) => setF({ ...f, advanceValue: e.target.value })}
          disabled={d} error={errors.advanceValue} hint="Suggested to staff when quoting" optional />
        <Input label="Minimum notice" suffix="days" inputMode="numeric" value={f.minNoticeDays} onChange={(e) => setF({ ...f, minNoticeDays: e.target.value })} disabled={d} error={errors.minNoticeDays} optional />
        <Input label="Date hold lasts" suffix="hours" inputMode="numeric" value={f.holdHours} onChange={(e) => setF({ ...f, holdHours: e.target.value })} disabled={d}
          hint="Empty = staff cannot hold dates" error={errors.holdHours} optional />
      </div>
      <Textarea label="Cancellation policy" value={f.cancellationPolicy} onChange={(e) => setF({ ...f, cancellationPolicy: e.target.value })} rows={3} maxLength={4000} disabled={d}
        hint="Shown to customers" optional />
      {errors.form ? <p role="alert" className="text-body-sm text-error">{errors.form}</p> : null}
      {!d ? <div><Button variant="secondary" loading={saving} onClick={save}>Save rules</Button></div> : null}
    </Section>
  );
}

const emptyPackage = { name: "", description: "", inclusions: "", pricePerPerson: "", minGuests: "", active: true, sortOrder: "0" };

function PackagesForm({ setup, onSaved }: { setup: HallSetup; onSaved: (s: HallSetup, message: string) => void }) {
  const [editing, setEditing] = useState<HallPackage | null>(null);
  const [f, setF] = useState(emptyPackage);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const d = !setup.canEdit;
  const edit = (p: HallPackage | null) => {
    setEditing(p);
    setErrors({});
    setF(p ? { name: p.name, description: p.description ?? "", inclusions: p.inclusions.join("\n"), pricePerPerson: text(p.pricePerPerson), minGuests: text(p.minGuests), active: p.active, sortOrder: String(p.sortOrder) }
      : { ...emptyPackage, sortOrder: String(setup.packages.length + 1) });
  };
  const save = async () => {
    setSaving(true);
    const body: PackageInput = { name: f.name.trim(), description: f.description.trim() || null, inclusions: f.inclusions.trim() || null,
      pricePerPerson: f.pricePerPerson.trim() || null, minGuests: num(f.minGuests), active: f.active, sortOrder: Number(f.sortOrder) || 0 };
    try {
      const s = editing ? await staffHallApi.updatePackage(editing.id, body) : await staffHallApi.addPackage(body);
      onSaved(s, editing ? "Package updated." : "Package added.");
      setEditing(null);
      setF({ ...emptyPackage, sortOrder: String(s.packages.length + 1) });
    } catch (e) { setErrors(fieldErrors(e)); focusFirstProblem("dialog[open]"); } finally { setSaving(false); }
  };
  return (
    <Section title="Packages" subtitle="Shown on the Party Hall page. The estimate customers see is package price × guests.">
      {setup.packages.length === 0 ? <p className="text-body-sm text-ink-soft">No packages yet.</p> : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {setup.packages.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-body-sm">
              <span className="flex flex-col">
                <span className="font-semibold text-ink">{p.name}</span>
                <span className="text-caption text-muted">{p.pricePerPerson ? `${formatInr(p.pricePerPerson)} / person` : "No price"}{p.minGuests ? ` · min ${p.minGuests}` : ""}</span>
              </span>
              <span className="flex items-center gap-2">
                {!p.active ? <Badge tone="neutral">Off</Badge> : null}
                {!d ? <Button size="sm" variant="ghost" onClick={() => edit(p)}>Edit</Button> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!d ? (
        <div className="flex flex-col gap-4 rounded-lg border border-dashed border-line p-4">
          <h4 className="text-label font-semibold text-ink">{editing ? `Edit ${editing.name}` : "Add a package"}</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} error={errors.name} required />
            <Input label="Price per person" prefix="₹" inputMode="decimal" value={f.pricePerPerson} onChange={(e) => setF({ ...f, pricePerPerson: e.target.value })} error={errors.pricePerPerson} optional />
            <Input label="Minimum guests" inputMode="numeric" value={f.minGuests} onChange={(e) => setF({ ...f, minGuests: e.target.value })} error={errors.minGuests} optional />
            <Input label="Display order" inputMode="numeric" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} />
          </div>
          <Textarea label="Inclusions" value={f.inclusions} onChange={(e) => setF({ ...f, inclusions: e.target.value })} rows={3} maxLength={2000} hint="One per line" optional />
          <Textarea label="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={2} maxLength={2000} optional />
          <Checkbox label="Active (shown to customers)" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          {errors.form ? <p role="alert" className="text-body-sm text-error">{errors.form}</p> : null}
          <div className="flex gap-3">
            {editing ? <Button variant="outline" onClick={() => edit(null)}>Cancel edit</Button> : null}
            <Button variant="secondary" loading={saving} disabled={!f.name.trim()} onClick={save}>{editing ? "Save package" : "Add package"}</Button>
          </div>
        </div>
      ) : null}
    </Section>
  );
}
