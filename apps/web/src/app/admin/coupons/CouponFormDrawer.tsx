"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox, RadioGroup, Toggle } from "@/components/ui/Choice";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { Drawer } from "@/components/ui/Modal";
import { ApiError } from "@/lib/api";
import {
  adminCouponApi, fromIstInput, toIstInput,
  type AdminCoupon, type CouponInput, type DiscountType, type MenuOptions, type PickupScope,
} from "@/lib/coupons";

export type FormTarget = { mode: "create" } | { mode: "edit" | "duplicate"; coupon: AdminCoupon };

type Form = {
  code: string; name: string; description: string; internalNotes: string;
  discountType: DiscountType; discountValue: string; maxDiscountAmount: string;
  minOrderAmount: string; maxOrderAmount: string; fulfilmentScope: PickupScope;
  validFrom: string; validUntil: string;
  usageLimitTotal: string; usageLimitPerCustomer: string; minItemQuantity: string;
  scope: "ALL" | "SELECTED";
  includeCategoryIds: string[]; includeItemIds: string[]; excludeCategoryIds: string[]; excludeItemIds: string[];
  excludeDiscountedItems: boolean; listed: boolean; active: boolean;
};

const EMPTY: Form = {
  code: "", name: "", description: "", internalNotes: "", discountType: "PERCENT", discountValue: "", maxDiscountAmount: "",
  minOrderAmount: "", maxOrderAmount: "", fulfilmentScope: "BOTH", validFrom: "", validUntil: "",
  usageLimitTotal: "", usageLimitPerCustomer: "", minItemQuantity: "", scope: "ALL",
  includeCategoryIds: [], includeItemIds: [], excludeCategoryIds: [], excludeItemIds: [],
  excludeDiscountedItems: false, listed: false, active: true,
};

const trimMoney = (v: string | null) => (v === null ? "" : v.replace(/\.00$/, ""));

function formOf(target: FormTarget): Form {
  if (target.mode === "create") return EMPTY;
  const c = target.coupon;
  const copy = target.mode === "duplicate";
  return {
    // A copy needs its own code and starts unlisted, so nothing goes live by accident.
    code: copy ? "" : c.code,
    name: c.name ?? "", description: c.description ?? "", internalNotes: c.internalNotes ?? "",
    discountType: c.discountType, discountValue: trimMoney(c.discountValue), maxDiscountAmount: trimMoney(c.maxDiscountAmount),
    minOrderAmount: trimMoney(c.minOrderAmount), maxOrderAmount: trimMoney(c.maxOrderAmount), fulfilmentScope: c.fulfilmentScope,
    validFrom: toIstInput(c.validFrom), validUntil: toIstInput(c.validUntil),
    usageLimitTotal: c.usageLimitTotal?.toString() ?? "", usageLimitPerCustomer: c.usageLimitPerCustomer?.toString() ?? "",
    minItemQuantity: c.minItemQuantity?.toString() ?? "",
    scope: c.includeCategoryIds.length + c.includeItemIds.length > 0 ? "SELECTED" : "ALL",
    includeCategoryIds: c.includeCategoryIds, includeItemIds: c.includeItemIds,
    excludeCategoryIds: c.excludeCategoryIds, excludeItemIds: c.excludeItemIds,
    excludeDiscountedItems: c.excludeDiscountedItems, listed: copy ? false : c.listed, active: c.active,
  };
}

const num = (v: string): number | null => (v.trim() === "" ? null : Number(v));

/** What the server would refuse anyway, said next to the field before the request is made. */
function check(f: Form): Record<string, string> {
  const e: Record<string, string> = {};
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(f.code.trim())) e.code = "Use 3 to 30 letters, numbers, hyphens or underscores, with no spaces";
  const value = num(f.discountValue);
  if (value === null || Number.isNaN(value) || value <= 0) e.discountValue = "Enter the discount";
  else if (f.discountType === "PERCENT" && value > 100) e.discountValue = "A percentage discount can be at most 100";
  const money: [keyof Form, string][] = [["maxDiscountAmount", "maximum discount"], ["minOrderAmount", "minimum order"], ["maxOrderAmount", "maximum order"]];
  for (const [key, label] of money) {
    const n = num(f[key] as string);
    if (n !== null && (Number.isNaN(n) || n < 0)) e[key] = `Enter the ${label} as an amount`;
  }
  const min = num(f.minOrderAmount), max = num(f.maxOrderAmount);
  if (min !== null && max !== null && max < min) e.maxOrderAmount = "The maximum order cannot be less than the minimum order";
  const whole: [keyof Form, string][] = [["usageLimitTotal", "total limit"], ["usageLimitPerCustomer", "limit per customer"], ["minItemQuantity", "minimum quantity"]];
  for (const [key, label] of whole) {
    const n = num(f[key] as string);
    if (n !== null && (!Number.isInteger(n) || n < 1)) e[key] = `Enter the ${label} as a whole number of 1 or more`;
  }
  const from = fromIstInput(f.validFrom), until = fromIstInput(f.validUntil);
  if (from && until && until <= from) e.validUntil = "The expiry must be after the start";
  if (f.scope === "SELECTED" && f.includeCategoryIds.length + f.includeItemIds.length === 0) e.includeItemIds = "Choose at least one category or dish, or apply the coupon to the entire menu";
  return e;
}

function inputOf(f: Form): CouponInput {
  const selected = f.scope === "SELECTED";
  return {
    code: f.code.trim().toUpperCase(),
    name: f.name.trim() || null, description: f.description.trim() || null, internalNotes: f.internalNotes.trim() || null,
    discountType: f.discountType, discountValue: Number(f.discountValue),
    maxDiscountAmount: f.discountType === "PERCENT" ? num(f.maxDiscountAmount) : null,
    minOrderAmount: num(f.minOrderAmount), maxOrderAmount: num(f.maxOrderAmount),
    validFrom: fromIstInput(f.validFrom), validUntil: fromIstInput(f.validUntil),
    usageLimitTotal: num(f.usageLimitTotal), usageLimitPerCustomer: num(f.usageLimitPerCustomer),
    fulfilmentScope: f.fulfilmentScope, minItemQuantity: num(f.minItemQuantity),
    excludeDiscountedItems: f.excludeDiscountedItems, listed: f.listed, active: f.active,
    includeCategoryIds: selected ? f.includeCategoryIds : [], includeItemIds: selected ? f.includeItemIds : [],
    excludeCategoryIds: f.excludeCategoryIds, excludeItemIds: f.excludeItemIds,
  };
}

/**
 * Create, edit or duplicate a coupon. The same rules are checked again on the server, which also has
 * the last word on a duplicate code.
 */
export function CouponFormDrawer({ target, onClose, onSaved }: {
  target: FormTarget | null;
  onClose: () => void;
  onSaved: (coupon: AdminCoupon, created: boolean) => void;
}) {
  // Remounting per target gives every coupon a fresh form with nothing left over from the last one.
  const key = target ? `${target.mode}:${target.mode === "create" ? "new" : target.coupon.id}` : "closed";
  return target
    ? <CouponForm key={key} target={target} onClose={onClose} onSaved={onSaved} />
    : <Drawer open={false} onClose={onClose} title="Coupon" />;
}

function CouponForm({ target, onClose, onSaved }: { target: FormTarget; onClose: () => void; onSaved: (c: AdminCoupon, created: boolean) => void }) {
  const [f, setF] = useState<Form>(() => formOf(target));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState<MenuOptions | null>(null);
  const [menuError, setMenuError] = useState(false);

  useEffect(() => {
    let live = true;
    adminCouponApi.menuOptions().then((m) => { if (live) setMenu(m); }, () => { if (live) setMenuError(true); });
    return () => { live = false; };
  }, []);

  const editing = target.mode === "edit" ? target.coupon : null;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrors((p) => (p[k as string] ? { ...p, [k as string]: "" } : p));
  };

  const categoryOptions = useMemo(() => (menu?.categories ?? []).map((c) => ({ id: c.id, label: c.active ? c.name : `${c.name} (hidden)` })), [menu]);
  const itemOptions = useMemo(() => {
    const names = new Map((menu?.categories ?? []).map((c) => [c.id, c.name]));
    return (menu?.items ?? []).map((i) => ({ id: i.id, label: i.name, note: names.get(i.categoryId) }));
  }, [menu]);

  async function save() {
    const found = check(f);
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      setFormError("Please correct the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      const saved = editing ? await adminCouponApi.update(editing.id, inputOf(f)) : await adminCouponApi.create(inputOf(f));
      onSaved(saved, !editing);
    } catch (e) {
      const err = e as ApiError;
      if (err.fields?.length) setErrors(Object.fromEntries(err.fields.map((x) => [x.field, x.message])));
      setFormError(err.fields?.length ? "Please correct the highlighted fields." : err.message);
      setSaving(false);
    }
  }

  const percent = f.discountType === "PERCENT";
  const title = target.mode === "edit" ? `Edit ${target.coupon.code}` : target.mode === "duplicate" ? `Duplicate ${target.coupon.code}` : "Create coupon";

  return (
    <Drawer open onClose={onClose} title={title} width={640} dismissible={!saving}
      description={target.mode === "duplicate" ? "Everything is copied except the code. Give the copy its own code." : undefined}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          {formError ? <p role="alert" className="mr-auto text-body-sm text-error">{formError}</p> : null}
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={() => void save()} loading={saving}>{editing ? "Save changes" : "Create coupon"}</Button>
        </div>
      )}>
      <form className="flex min-w-0 flex-col gap-8" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Section title="Basic information">
          <Input label="Coupon code" required value={f.code} maxLength={30} autoComplete="off" spellCheck={false}
            onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s+/g, ""))}
            error={errors.code || undefined} disabled={!!editing?.used}
            hint={editing?.used ? "This code is on past orders, so it cannot be changed." : "Customers type this in the cart. Capitals are used automatically."} />
          <Input label="Title" optional value={f.name} maxLength={80} onChange={(e) => set("name", e.target.value)}
            error={errors.name || undefined} hint="Shown to customers, e.g. Welcome offer" />
          <Textarea label="Description" optional rows={2} maxLength={300} value={f.description} onChange={(e) => set("description", e.target.value)}
            error={errors.description || undefined} hint="Shown to customers under the offer" />
          <Textarea label="Internal notes" optional rows={2} maxLength={500} value={f.internalNotes} onChange={(e) => set("internalNotes", e.target.value)}
            error={errors.internalNotes || undefined} hint="Staff only. Customers never see this." />
        </Section>

        <Section title="Discount">
          <RadioGroup legend="Discount type" name="discountType" variant="card" value={f.discountType}
            onChange={(v) => set("discountType", v as DiscountType)}
            options={[
              { value: "PERCENT", label: "Percentage", description: "e.g. 10% off" },
              { value: "FLAT", label: "Fixed amount", description: "e.g. ₹100 off" },
            ]} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
            <Input label={percent ? "Percentage off" : "Amount off"} required inputMode="decimal" value={f.discountValue}
              onChange={(e) => set("discountValue", e.target.value)} error={errors.discountValue || undefined}
              prefix={percent ? undefined : "₹"} suffix={percent ? "%" : undefined} />
            {percent ? (
              <Input label="Maximum discount" optional inputMode="decimal" prefix="₹" value={f.maxDiscountAmount}
                onChange={(e) => set("maxDiscountAmount", e.target.value)} error={errors.maxDiscountAmount || undefined}
                hint="The most one order can save" />
            ) : null}
          </div>
          {!percent ? <p className="text-caption text-muted">A fixed amount never takes off more than the dishes it applies to are worth.</p> : null}
        </Section>

        <Section title="Rules">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
            <Input label="Minimum order" optional inputMode="decimal" prefix="₹" value={f.minOrderAmount}
              onChange={(e) => set("minOrderAmount", e.target.value)} error={errors.minOrderAmount || undefined} hint="Item subtotal, before GST" />
            <Input label="Maximum order" optional inputMode="decimal" prefix="₹" value={f.maxOrderAmount}
              onChange={(e) => set("maxOrderAmount", e.target.value)} error={errors.maxOrderAmount || undefined} />
          </div>
          <Select label="Applies to orders for" value={f.fulfilmentScope} onChange={(e) => set("fulfilmentScope", e.target.value as PickupScope)}
            options={[
              { value: "BOTH", label: "Self pickup and drive-in pickup" },
              { value: "SELF_PICKUP", label: "Self pickup only" },
              { value: "DRIVE_IN", label: "Drive-in pickup only" },
            ]} />
        </Section>

        <Section title="Validity" note="Dates and times are Indian Standard Time. Leave both empty for a coupon that works until you disable it.">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
            <Input label="Starts" optional type="datetime-local" value={f.validFrom} onChange={(e) => set("validFrom", e.target.value)}
              error={errors.validFrom || undefined} hint="Starts working by itself at this time" />
            <Input label="Expires" optional type="datetime-local" value={f.validUntil} onChange={(e) => set("validUntil", e.target.value)}
              error={errors.validUntil || undefined} hint="Stops working by itself at this time" />
          </div>
        </Section>

        <Section title="Usage limits" note="Customers order with their mobile number, so a limit per customer is a limit per number. Set it to 1 for a one-time coupon.">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
            <Input label="Total uses" optional inputMode="numeric" value={f.usageLimitTotal} onChange={(e) => set("usageLimitTotal", e.target.value)}
              error={errors.usageLimitTotal || undefined} hint="Across all customers" />
            <Input label="Uses per customer" optional inputMode="numeric" value={f.usageLimitPerCustomer}
              onChange={(e) => set("usageLimitPerCustomer", e.target.value)} error={errors.usageLimitPerCustomer || undefined} />
          </div>
        </Section>

        <Section title="Applies to">
          <RadioGroup legend="Which dishes get the discount" name="scope" value={f.scope} onChange={(v) => set("scope", v as Form["scope"])}
            options={[{ value: "ALL", label: "Entire menu" }, { value: "SELECTED", label: "Selected categories and dishes" }]} />
          {menuError ? <p role="alert" className="text-body-sm text-error">The menu could not be loaded, so categories and dishes cannot be chosen right now.</p> : null}
          {f.scope === "SELECTED" ? (
            <>
              <Picker label="Categories" options={categoryOptions} selected={f.includeCategoryIds} loading={!menu && !menuError}
                onChange={(v) => { set("includeCategoryIds", v); setErrors((p) => ({ ...p, includeItemIds: "", includeCategoryIds: "" })); }}
                error={errors.includeCategoryIds} />
              <Picker label="Dishes" options={itemOptions} selected={f.includeItemIds} loading={!menu && !menuError}
                onChange={(v) => set("includeItemIds", v)} error={errors.includeItemIds} />
            </>
          ) : null}
          <Input label="Minimum number of items" optional inputMode="numeric" value={f.minItemQuantity}
            onChange={(e) => set("minItemQuantity", e.target.value)} error={errors.minItemQuantity || undefined}
            hint="How many of the dishes above must be in the cart" />
        </Section>

        <Section title="Exclusions" note="Excluded dishes stay in the order at full price; the discount is worked out on the rest.">
          <Picker label="Excluded categories" options={categoryOptions} selected={f.excludeCategoryIds} loading={!menu && !menuError}
            onChange={(v) => set("excludeCategoryIds", v)} error={errors.excludeCategoryIds} />
          <Picker label="Excluded dishes" options={itemOptions} selected={f.excludeItemIds} loading={!menu && !menuError}
            onChange={(v) => set("excludeItemIds", v)} error={errors.excludeItemIds} />
          <Checkbox label="Leave out dishes already on offer" description="Dishes that show a higher crossed-out price on the menu"
            checked={f.excludeDiscountedItems} onChange={(e) => set("excludeDiscountedItems", e.target.checked)} />
        </Section>

        <Section title="Status">
          <Toggle label="Enabled" description="A disabled coupon is refused at once. An enabled one works only inside its dates and limits."
            checked={f.active} onChange={(v) => set("active", v)} />
          <Toggle label="Show under Available offers" description="Lists this coupon in the cart for every customer. Leave off for codes you hand out privately."
            checked={f.listed} onChange={(v) => set("listed", v)} />
        </Section>
      </form>
    </Drawer>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-h4 font-semibold text-ink">{title}</h3>
        {note ? <p className="text-caption text-muted">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A searchable tick list for choosing several categories or dishes. */
function Picker({ label, options, selected, onChange, loading, error }: {
  label: string;
  options: { id: string; label: string; note?: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
  error?: string;
}) {
  const [q, setQ] = useState("");
  const shown = q.trim() ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : options;
  const chosen = new Set(selected);
  const toggle = (id: string) => onChange(chosen.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 flex w-full items-center justify-between gap-3 text-label font-semibold text-ink">
        <span>{label}</span>
        <span className="text-caption font-normal text-muted">{selected.length === 0 ? "None chosen" : `${selected.length} chosen`}</span>
      </legend>
      {options.length > 8 ? (
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}`} aria-label={`Search ${label.toLowerCase()}`}
          className="h-10 w-full rounded-md border border-line bg-white px-3 text-body-sm text-ink outline-none placeholder:text-muted focus:border-brand-green focus:ring-1 focus:ring-inset focus:ring-brand-green" />
      ) : null}
      <div className="max-h-48 overflow-y-auto overscroll-y-contain rounded-md border border-line bg-white">
        {loading ? <p className="px-3 py-3 text-body-sm text-muted">Loading the menu…</p>
          : options.length === 0 ? <p className="px-3 py-3 text-body-sm text-muted">Nothing on the menu to choose yet.</p>
          : shown.length === 0 ? <p className="px-3 py-3 text-body-sm text-muted">Nothing matches “{q.trim()}”.</p>
          : (
            <ul>
              {shown.map((o) => (
                <li key={o.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-body-sm text-ink hover:bg-cream">
                    <input type="checkbox" checked={chosen.has(o.id)} onChange={() => toggle(o.id)} className="size-4 shrink-0 accent-brand-green" />
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.note ? <span className="shrink-0 text-caption text-muted">{o.note}</span> : null}
                  </label>
                </li>
              ))}
            </ul>
          )}
      </div>
      {error ? <p role="alert" className="text-caption text-error">{error}</p> : null}
    </fieldset>
  );
}
