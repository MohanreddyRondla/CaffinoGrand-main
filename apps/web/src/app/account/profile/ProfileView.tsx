"use client";

import { useState, type FormEvent } from "react";
import { AccountCard, useAccount } from "@/components/account/AccountContext";
import { markSignedIn } from "@/hooks/useSiteData";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";
import { customerApi } from "@/lib/customer-api";
import { formatIndianPhone } from "@/lib/format";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ProfilePage() {
  const { profile, setProfile } = useAccount();
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: profile.fullName ?? "",
    email: profile.email ?? "",
    vehicleNumber: profile.vehicleNumber ?? "",
    vehicleDescription: profile.vehicleDescription ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function save(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (form.fullName.trim().length > 120) next.fullName = "Use at most 120 characters.";
    if (form.email.trim() && !EMAIL.test(form.email.trim())) next.email = "Enter a valid email address.";
    if (form.vehicleNumber.replace(/\s/g, "").length > 20) next.vehicleNumber = "Use at most 20 characters.";
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) { focusFirstProblem("main form"); return; }
    setSaving(true);
    try {
      const updated = await customerApi.updateProfile({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        vehicleNumber: form.vehicleNumber.trim(),
        vehicleDescription: form.vehicleDescription.trim(),
      });
      setProfile(updated);
      markSignedIn(updated.fullName);
      setForm((f) => ({ ...f, vehicleNumber: updated.vehicleNumber ?? "" }));
      toast.show("Profile saved.");
    } catch (err) {
      const apiErr = err as ApiError;
      const fieldErrors = Object.fromEntries(apiErr.fields.map((f) => [f.field, f.message]));
      setErrors(fieldErrors);
      focusFirstProblem("main form");
      if (!apiErr.fields.length && apiErr.code !== "SESSION_EXPIRED") setFormError(apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountCard title="Profile">
      <form noValidate onSubmit={save} className="flex flex-col gap-5">
        <div className="grid gap-5 md:grid-cols-2">
          <Input label="Full name" value={form.fullName} onChange={set("fullName")} placeholder="Your name" hint="Used on pickup tickets and bookings" error={errors.fullName} maxLength={120} autoComplete="name" />
          <Input label="Mobile number" value={formatIndianPhone(profile.phone)} disabled hint="Verified by OTP. It cannot be changed here." />
          <Input label="Email" type="email" value={form.email} onChange={set("email")} placeholder="you@example.com" optional error={errors.email} autoComplete="email" />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="text-label font-semibold text-ink">Saved vehicle</h3>
          <p className="text-caption text-muted">For drive-in pickup, so our staff can find your car.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <Input label="Vehicle number" value={form.vehicleNumber} onChange={set("vehicleNumber")} placeholder="e.g. TS 02 AB 1234" optional error={errors.vehicleNumber} />
          <Input label="Car colour / model" value={form.vehicleDescription} onChange={set("vehicleDescription")} placeholder="e.g. White hatchback" optional maxLength={100} />
        </div>
        <FormError message={formError} />
        <Button type="submit" loading={saving} className="self-start">Save changes</Button>
      </form>
    </AccountCard>
  );
}
