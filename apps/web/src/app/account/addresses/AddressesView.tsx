"use client";

import { useState, type FormEvent } from "react";
import { AccountCard } from "@/components/account/AccountContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Choice";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { MapPinIcon, PlusIcon } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useApiQuery } from "@/hooks/useApiCall";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";
import { customerApi, type NewAddress } from "@/lib/customer-api";
import type { Address } from "@/lib/types";

const EMPTY: NewAddress = { label: "", line1: "", line2: "", landmark: "", city: "Karimnagar", state: "Telangana", postalCode: "", isDefault: false };

export default function AddressesPage() {
  const { data, error, loading, reload } = useApiQuery(customerApi.addresses);
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await customerApi.deleteAddress(deleting.id);
      toast.show("Address deleted.");
      await reload();
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  async function makeDefault(a: Address) {
    try {
      await customerApi.makeDefaultAddress(a.id);
      toast.show("Default address updated.");
      await reload();
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    }
  }

  return (
    <AccountCard
      title="Saved addresses"
      action={<Button size="sm" variant="outline" iconLeft={<PlusIcon size={16} />} onClick={() => setAdding(true)}>Add address</Button>}
    >
      <p className="text-body-sm text-ink-soft">Orders are for self pickup and drive-in pickup for now. Saved addresses will be used when delivery starts.</p>
      {loading ? (
        <div className="grid gap-3 md:grid-cols-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-cream" />)}</div>
      ) : error ? (
        <EmptyState title="Addresses could not be loaded" description={error.message} action={<Button variant="outline" onClick={() => void reload()}>Try again</Button>} />
      ) : data && data.length > 0 ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 rounded-lg border border-line p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body font-semibold text-ink">{a.label || "Address"}</span>
                {a.isDefault ? <Badge tone="green">Default</Badge> : null}
              </div>
              <p className="text-body-sm text-ink-soft">
                {[a.line1, a.line2, a.landmark, `${a.city}, ${a.state} ${a.postalCode}`].filter(Boolean).join(", ")}
              </p>
              <div className="mt-1 flex gap-3">
                {!a.isDefault ? <Button size="sm" variant="ghost" onClick={() => void makeDefault(a)}>Make default</Button> : null}
                <Button size="sm" variant="ghost" className="text-error hover:bg-error-bg" onClick={() => setDeleting(a)}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<MapPinIcon />} title="No saved addresses" description="Add an address to use it when delivery becomes available." />
      )}

      <AddressDrawer open={adding} onClose={() => setAdding(false)} onSaved={async () => { setAdding(false); toast.show("Address saved."); await reload(); }} />
      <ConfirmDialog
        open={!!deleting}
        tone="danger"
        title="Delete this address?"
        description={deleting ? [deleting.label, deleting.line1].filter(Boolean).join(" – ") : undefined}
        confirmLabel="Delete address"
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </AccountCard>
  );
}

function AddressDrawer({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<NewAddress>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof NewAddress) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!form.line1.trim()) next.line1 = "Enter the house / flat and street.";
    if (!form.city.trim()) next.city = "Enter the city.";
    if (!form.state.trim()) next.state = "Enter the state.";
    if (!/^[1-9]\d{5}$/.test(form.postalCode.trim())) next.postalCode = "Enter a 6-digit PIN code.";
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) { focusFirstProblem("#address-form"); return; }
    setSaving(true);
    try {
      await customerApi.addAddress({ ...form, postalCode: form.postalCode.trim() });
      setForm(EMPTY);
      onSaved();
    } catch (err) {
      const apiErr = err as ApiError;
      setErrors(Object.fromEntries(apiErr.fields.map((f) => [f.field, f.message])));
      if (!apiErr.fields.length) setFormError(apiErr.message);
      else focusFirstProblem("#address-form");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add address"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="address-form" loading={saving}>Save address</Button></>}
    >
      <form id="address-form" noValidate onSubmit={submit} className="flex flex-col gap-4 pt-4">
        <Input label="Label" value={form.label} onChange={set("label")} placeholder="e.g. Home, Work" optional maxLength={40} />
        <Input label="House / flat and street" value={form.line1} onChange={set("line1")} required error={errors.line1} maxLength={200} autoComplete="address-line1" />
        <Input label="Area" value={form.line2} onChange={set("line2")} optional maxLength={200} autoComplete="address-line2" />
        <Input label="Landmark" value={form.landmark} onChange={set("landmark")} optional maxLength={120} />
        <div className="grid grid-cols-2 gap-4">
          <Input label="City" value={form.city} onChange={set("city")} required error={errors.city} autoComplete="address-level2" />
          <Input label="PIN code" value={form.postalCode} onChange={set("postalCode")} required error={errors.postalCode} inputMode="numeric" maxLength={6} autoComplete="postal-code" />
        </div>
        <Input label="State" value={form.state} onChange={set("state")} required error={errors.state} autoComplete="address-level1" />
        <Checkbox label="Make this my default address" checked={form.isDefault} onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))} />
        <FormError message={formError} />
      </form>
    </Drawer>
  );
}
