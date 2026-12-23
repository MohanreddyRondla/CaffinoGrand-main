"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox, RadioGroup, Toggle } from "@/components/ui/Choice";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { FoodImage } from "@/components/food/FoodImage";
import { Drawer } from "@/components/ui/Modal";
import type { DietType } from "@/components/food/DietMarker";
import { adminMenuApi, IMAGE_PATTERN, PRICE_PATTERN, type AdminCategory, type AdminItemDetail, type OptionKind } from "@/lib/admin-menu";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";

type OptionRow = { key: string; id?: string; kind: OptionKind; name: string; price: string; isDefault: boolean; available: boolean };

type Form = {
  name: string;
  categoryId: string;
  price: string;
  description: string;
  dietType: DietType;
  prepTimeMinutes: string;
  available: boolean;
  featured: boolean;
  bestseller: boolean;
  newArrival: boolean;
  originalPrice: string;
  imageUrl: string;
  longDescription: string;
  dietaryInfo: string;
  options: OptionRow[];
};

const EMPTY: Form = {
  name: "", categoryId: "", price: "", description: "", dietType: "VEG", prepTimeMinutes: "", available: true, featured: false,
  bestseller: false, newArrival: false, originalPrice: "", imageUrl: "", longDescription: "", dietaryInfo: "", options: [],
};

/** Approved design: "Max 160 characters". */
const DESCRIPTION_MAX = 160;

let rowSeq = 0;
const newKey = () => `row-${rowSeq++}`;

function toForm(detail: AdminItemDetail): Form {
  const i = detail.item;
  return {
    name: i.name,
    categoryId: i.categoryId,
    price: i.price,
    description: i.description ?? "",
    dietType: i.dietType,
    prepTimeMinutes: i.prepTimeMinutes == null ? "" : String(i.prepTimeMinutes),
    available: i.available,
    featured: i.featured,
    bestseller: i.bestseller ?? false,
    newArrival: i.newArrival ?? false,
    originalPrice: i.originalPrice ?? "",
    imageUrl: i.imageUrl ?? "",
    longDescription: i.longDescription ?? "",
    dietaryInfo: i.dietaryInfo ?? "",
    options: detail.options.map((o) => ({ key: newKey(), id: o.id, kind: o.kind, name: o.name, price: o.price, isDefault: o.isDefault, available: o.available })),
  };
}

/**
 * "Add menu item" drawer (approved design, spec 4.15), also used to edit a dish: name, category,
 * price, description, type, "Available now", plus what the menu model already supports and the
 * design does not show (preparation time, featured, portions and add-ons).
 *
 * Photo: there is no upload storage yet, so a photo is given as the path of an image shipped with the website
 * ("/menu/…") or an https address, and previewed here. Also: "was" price, bestseller / new flags, a longer
 * description for the dish page and dietary information.
 * Money is typed and sent as text ("249.50"); it is checked here and again by the server.
 */
export function ItemDrawer({ open, itemId, categories, defaultCategoryId, onClose, onSaved }: {
  open: boolean;
  /** Dish to edit; null to add a new one. */
  itemId: string | null;
  categories: AdminCategory[];
  defaultCategoryId?: string | null;
  onClose: () => void;
  onSaved: (detail: AdminItemDetail, created: boolean) => void;
}) {
  const [form, setForm] = useState<Form>(EMPTY);
  const [loaded, setLoaded] = useState<AdminItemDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const start = window.setTimeout(() => {
      setErrors({});
      setLoadError(null);
      setLoaded(null);
      if (!itemId) {
        setForm({ ...EMPTY, categoryId: defaultCategoryId ?? "" });
        return;
      }
      adminMenuApi.item(itemId).then(
        (d) => { if (!cancelled) { setLoaded(d); setForm(toForm(d)); } },
        (e: ApiError) => { if (!cancelled) setLoadError(e.message); },
      );
    }, 0);
    return () => { cancelled = true; window.clearTimeout(start); };
  }, [open, itemId, defaultCategoryId]);

  const editing = !!itemId;
  const loading = editing && !loaded && !loadError;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setOption = (key: string, patch: Partial<OptionRow>) =>
    setForm((f) => ({ ...f, options: f.options.map((o) => (o.key === key ? { ...o, ...patch } : patch.isDefault && o.kind === "PORTION" ? { ...o, isDefault: false } : o)) }));

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = "Enter the dish name";
    if (!form.categoryId) e.categoryId = "Choose a category";
    if (!PRICE_PATTERN.test(form.price.trim())) e.price = "Enter a price like 249 or 249.50";
    const was = form.originalPrice.trim();
    if (was && !PRICE_PATTERN.test(was)) e.originalPrice = "Enter a price like 299 or 299.50";
    else if (was && PRICE_PATTERN.test(form.price.trim()) && Number(was) <= Number(form.price.trim())) e.originalPrice = "The original price must be higher than the price";
    if (form.imageUrl.trim() && !IMAGE_PATTERN.test(form.imageUrl.trim())) e.imageUrl = "Use a site path like /menu/paneer-tikka.webp or an https address";
    const prep = form.prepTimeMinutes.trim();
    if (prep && (!/^\d+$/.test(prep) || Number(prep) < 1 || Number(prep) > 600)) e.prepTimeMinutes = "Enter minutes between 1 and 600";
    const seen = new Set<string>();
    form.options.forEach((o, i) => {
      if (!o.name.trim()) e[`options[${i}].name`] = "Enter a name";
      else if (seen.has(`${o.kind}|${o.name.trim().toLowerCase()}`)) e[`options[${i}].name`] = "This name is used twice";
      seen.add(`${o.kind}|${o.name.trim().toLowerCase()}`);
      if (!PRICE_PATTERN.test(o.price.trim())) e[`options[${i}].price`] = "Enter a price like 120 or 120.50";
    });
    return e;
  }

  async function save() {
    if (saving) return;
    const problems = validate();
    setErrors(problems);
    if (Object.keys(problems).length) { focusFirstProblem("dialog[open]"); return; }
    setSaving(true);
    try {
      // Photo, "was" price, long text, dietary info and the two flags. When editing they are always sent, so
      // emptying a field clears it on the server ("" = clear). A new dish sends only the ones that were filled in.
      const all = {
        bestseller: form.bestseller, newArrival: form.newArrival, originalPrice: form.originalPrice.trim(),
        imageUrl: form.imageUrl.trim(), longDescription: form.longDescription.trim(), dietaryInfo: form.dietaryInfo.trim(),
      };
      const presentation = itemId ? all : Object.fromEntries(Object.entries(all).filter(([, v]) => v !== "" && v !== false));
      const body = {
        name: form.name.trim(),
        categoryId: form.categoryId,
        price: form.price.trim(),
        description: form.description.trim() || null,
        dietType: form.dietType,
        prepTimeMinutes: form.prepTimeMinutes.trim() ? Number(form.prepTimeMinutes.trim()) : null,
        available: form.available,
        featured: form.featured,
        ...presentation,
        options: form.options.map((o) => ({ id: o.id, kind: o.kind, name: o.name.trim(), price: o.price.trim(), isDefault: o.kind === "PORTION" && o.isDefault, available: o.available })),
      };
      const detail = itemId ? await adminMenuApi.updateItem(itemId, body) : await adminMenuApi.createItem(body);
      onSaved(detail, !itemId);
    } catch (err) {
      const a = err as ApiError;
      setErrors(a.fields?.length ? Object.fromEntries(a.fields.map((f) => [f.field, f.message])) : { form: a.message });
      focusFirstProblem("dialog[open]");
    } finally {
      setSaving(false);
    }
  }

  const portions = form.options.filter((o) => o.kind === "PORTION");

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? "Edit menu item" : "Add menu item"}
      dismissible={!saving}
      footer={loadError ? undefined : (
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={() => void save()} loading={saving} disabled={loading}>Save item</Button>
        </>
      )}
    >
      {loadError ? (
        <div className="pt-5"><FormError message={loadError} /></div>
      ) : loading ? (
        <div className="flex flex-col gap-4 pt-5" aria-busy="true">
          <p className="sr-only" role="status">Loading the dish…</p>
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-md bg-cream" />)}
        </div>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex flex-col gap-4 pt-5">
          <div className="flex items-start gap-3">
            <FoodImage src={IMAGE_PATTERN.test(form.imageUrl.trim()) ? form.imageUrl.trim() : null} alt="" placeholder="" sizes="72px" className="mt-6 size-[72px] shrink-0 rounded-lg border border-line" />
            <div className="min-w-0 flex-1">
              <Input label="Photo" optional value={form.imageUrl} maxLength={500} placeholder="/menu/paneer-tikka.webp"
                hint="Path of an image on this website, or an https address. Uploading is not available yet."
                onChange={(e) => set("imageUrl", e.target.value)} error={errors.imageUrl} />
            </div>
          </div>
          <Input label="Item name" required value={form.name} maxLength={120} placeholder="e.g. Paneer Tikka" hint="Shown on the menu"
            onChange={(e) => set("name", e.target.value)} error={errors.name} />
          <Select label="Category" required value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)} error={errors.categoryId}
            placeholder="Select category"
            options={categories.map((c) => ({ value: c.id, label: c.active ? c.name : `${c.name} (switched off)` }))} />
          <Input label="Price (₹)" required value={form.price} inputMode="decimal" maxLength={11} placeholder="e.g. 249" prefix="₹"
            hint={portions.length ? "Used when no portion is chosen; portions below have their own price" : "Enter 0 for an item sold at MRP: it is listed as “MRP” and cannot be ordered online"}
            onChange={(e) => set("price", e.target.value)} error={errors.price} />
          <Input label="Original price (₹)" optional value={form.originalPrice} inputMode="decimal" maxLength={11} placeholder="e.g. 299" prefix="₹"
            hint="Shown struck through beside the price. Leave empty for none."
            onChange={(e) => set("originalPrice", e.target.value)} error={errors.originalPrice} />
          <Textarea label="Description" optional value={form.description} maxLength={DESCRIPTION_MAX} rows={3} placeholder="Short description of the dish"
            onChange={(e) => set("description", e.target.value)} error={errors.description} />
          <Textarea label="Full description" optional value={form.longDescription} maxLength={2000} rows={4} placeholder="Shown on the dish page"
            onChange={(e) => set("longDescription", e.target.value)} error={errors.longDescription} />
          <Input label="Dietary information" optional value={form.dietaryInfo} maxLength={300} placeholder="e.g. Contains dairy and nuts"
            onChange={(e) => set("dietaryInfo", e.target.value)} error={errors.dietaryInfo} />
          <RadioGroup legend="Type" name="dietType" value={form.dietType} onChange={(v) => set("dietType", v as DietType)} error={errors.dietType}
            options={[{ value: "VEG", label: "Veg" }, { value: "NON_VEG", label: "Non-veg" }, { value: "EGG", label: "Contains egg" }]}
            className="[&>div]:flex-row [&>div]:flex-wrap [&>div]:gap-5" />
          <Input label="Preparation time" optional value={form.prepTimeMinutes} inputMode="numeric" maxLength={3} suffix="min"
            hint="Used for the pickup estimate when it is longer than the restaurant default"
            onChange={(e) => set("prepTimeMinutes", e.target.value)} error={errors.prepTimeMinutes} />

          <div className="flex flex-col gap-4 rounded-lg border border-line p-4">
            <Toggle checked={form.available} onChange={(v) => set("available", v)} label="Available now" description="Customers can order this item" />
            <Toggle checked={form.featured} onChange={(v) => set("featured", v)} label="Featured" description="Shown first in its category and on the home page" />
            <Toggle checked={form.bestseller} onChange={(v) => set("bestseller", v)} label="Bestseller" description="Shows a Bestseller badge and appears under the bestseller filter" />
            <Toggle checked={form.newArrival} onChange={(v) => set("newArrival", v)} label="New" description="Shows a New badge" />
          </div>

          <fieldset className="flex min-w-0 flex-col gap-3 border-t border-line pt-4">
            <legend className="sr-only">Portions and add-ons</legend>
            <div>
              <h3 className="text-label font-semibold text-ink">Portions and add-ons</h3>
              <p className="text-caption text-muted">Optional. A portion replaces the price above; an add-on is added to it.</p>
            </div>
            {form.options.length === 0 ? <p className="text-body-sm text-ink-soft">This dish has no portions or add-ons.</p> : null}
            <ul className="flex flex-col gap-3">
              {form.options.map((o, i) => (
                <li key={o.key} className="flex min-w-0 flex-col gap-3 rounded-lg border border-line p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-caption font-semibold tracking-wide text-muted uppercase">{o.kind === "PORTION" ? "Portion" : "Add-on"}</span>
                    <Button variant="ghost" size="sm" aria-label={`Remove ${o.kind === "PORTION" ? "portion" : "add-on"} ${o.name || i + 1}`}
                      onClick={() => setForm((f) => ({ ...f, options: f.options.filter((x) => x.key !== o.key) }))}>
                      <TrashIcon size={16} />
                    </Button>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                    <Input label="Name" required value={o.name} maxLength={80} placeholder={o.kind === "PORTION" ? "e.g. Half" : "e.g. Extra cheese"}
                      onChange={(e) => setOption(o.key, { name: e.target.value })} error={errors[`options[${i}].name`]} />
                    <Input label="Price (₹)" required value={o.price} inputMode="decimal" maxLength={11} prefix="₹"
                      onChange={(e) => setOption(o.key, { price: e.target.value })} error={errors[`options[${i}].price`]} />
                  </div>
                  <div className="flex flex-wrap gap-x-6">
                    <Checkbox label="Available" checked={o.available} onChange={(e) => setOption(o.key, { available: e.target.checked })} />
                    {o.kind === "PORTION" ? (
                      <Checkbox label="Selected by default" checked={o.isDefault} onChange={(e) => setOption(o.key, { isDefault: e.target.checked })} />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
            {errors.options ? <FormError message={errors.options} /> : null}
            <div className="flex flex-wrap gap-3">
              {(["PORTION", "ADD_ON"] as const).map((kind) => (
                <Button key={kind} variant="outline" size="sm" iconLeft={<PlusIcon size={16} />} disabled={form.options.length >= 40}
                  onClick={() => setForm((f) => ({ ...f, options: [...f.options, { key: newKey(), kind, name: "", price: "", isDefault: false, available: true }] }))}>
                  {kind === "PORTION" ? "Add portion" : "Add add-on"}
                </Button>
              ))}
            </div>
          </fieldset>

          {loaded && loaded.timesOrdered > 0 ? (
            <p className="text-caption text-muted">
              On {loaded.timesOrdered} past {loaded.timesOrdered === 1 ? "order" : "orders"}. Those orders keep the name and price they were placed with.
            </p>
          ) : null}
          {errors.form ? <FormError message={errors.form} /> : null}
          {/* Lets Enter in a field submit the form (the visible buttons are in the drawer footer). */}
          <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
        </form>
      )}
    </Drawer>
  );
}
