"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Choice";
import { Input, Textarea } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { Modal } from "@/components/ui/Modal";
import { FoodImage } from "@/components/food/FoodImage";
import { adminMenuApi, IMAGE_PATTERN, type AdminCategory } from "@/lib/admin-menu";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";

/**
 * Add or edit a menu category: name, description and whether it is switched on. Switching a
 * category off hides its dishes from customers without deleting anything.
 */
export function CategoryDialog({ open, category, onClose, onSaved }: {
  open: boolean;
  /** Category to edit; null to add a new one. */
  category: AdminCategory | null;
  onClose: () => void;
  onSaved: (saved: AdminCategory, created: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const start = window.setTimeout(() => {
      setName(category?.name ?? "");
      setDescription(category?.description ?? "");
      setImageUrl(category?.imageUrl ?? "");
      setActive(category?.active ?? true);
      setErrors({});
    }, 0);
    return () => window.clearTimeout(start);
  }, [open, category]);

  async function save() {
    if (saving) return;
    if (!name.trim()) {
      setErrors({ name: "Enter a category name" });
      focusFirstProblem("dialog[open]");
      return;
    }
    const image = imageUrl.trim();
    if (image && !IMAGE_PATTERN.test(image)) {
      setErrors({ imageUrl: "Use a site path like /menu/categories/starters.webp or an https address" });
      focusFirstProblem("dialog[open]");
      return;
    }
    setSaving(true);
    try {
      // "" clears the picture of an existing category; a new one sends it only when filled in.
      const body = { name: name.trim(), description: description.trim() || null, active, ...(category || image ? { imageUrl: image } : {}) };
      const saved = category ? await adminMenuApi.updateCategory(category.id, body) : await adminMenuApi.createCategory(body);
      onSaved(saved, !category);
    } catch (err) {
      const a = err as ApiError;
      setErrors(a.fields?.length ? Object.fromEntries(a.fields.map((f) => [f.field, f.message]))
        : a.code === "CATEGORY_NAME_TAKEN" ? { name: a.message } : { form: a.message });
      focusFirstProblem("dialog[open]");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={category ? "Edit category" : "Add category"}
      dismissible={!saving}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="secondary" onClick={() => void save()} loading={saving}>Save category</Button>
        </>
      }
    >
      <form noValidate onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex flex-col gap-4">
        <Input label="Category name" required value={name} maxLength={80} placeholder="e.g. Starters" onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Textarea label="Description" optional value={description} maxLength={500} rows={3} onChange={(e) => setDescription(e.target.value)} error={errors.description} />
        <div className="flex items-start gap-3">
          <FoodImage src={IMAGE_PATTERN.test(imageUrl.trim()) ? imageUrl.trim() : null} alt="" placeholder="" sizes="72px" className="mt-6 size-[72px] shrink-0 rounded-lg border border-line" />
          <div className="min-w-0 flex-1">
            <Input label="Photo" optional value={imageUrl} maxLength={500} placeholder="/menu/categories/starters.webp"
              hint="Path of an image on this website, or an https address." onChange={(e) => setImageUrl(e.target.value)} error={errors.imageUrl} />
          </div>
        </div>
        <Toggle checked={active} onChange={setActive} label="Shown on the menu"
          description={active ? "Customers see this category and its dishes" : "Hidden from customers; its dishes cannot be ordered"} />
        {category && !active && category.itemCount > 0 ? (
          <p className="text-caption text-muted">
            {category.itemCount} {category.itemCount === 1 ? "dish" : "dishes"} in this category will be hidden from the website until it is switched on again.
          </p>
        ) : null}
        {errors.form ? <FormError message={errors.form} /> : null}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}
