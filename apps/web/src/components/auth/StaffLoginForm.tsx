"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { FormError, InfoBanner } from "@/components/ui/FormError";
import { EyeIcon, EyeOffIcon } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { safeNext, staffAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { focusFirstProblem } from "@/lib/focus";

/**
 * Staff sign-in (Owner, Manager, Kitchen staff) inside the floating card on the staff login page.
 * Both fields are required and the credentials are checked by the API; sign-in itself is unchanged.
 * The password can be revealed with the eye button (type only, the value is untouched), and the
 * submit button is disabled while the request is in flight so a double click cannot sign in twice.
 */
export function StaffLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"), "/admin");
  const expired = params.get("expired") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [missing, setMissing] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const m = { email: email ? undefined : "Enter your email.", password: password ? undefined : "Enter your password." };
    setMissing(m);
    if (m.email || m.password) {
      focusFirstProblem("#staff-login");
      return;
    }
    setBusy(true);
    try {
      await staffAuth.login(email.trim(), password);
      setPassword("");
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError((err as ApiError).message);
      setPassword("");
      setBusy(false);
      // The message is announced (role="alert"); the password was cleared, so that is where to type next.
      requestAnimationFrame(() => document.getElementById("password")?.focus());
    }
  }

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword((shown) => !shown)}
      aria-label={showPassword ? "Hide password" : "Show password"}
      aria-pressed={showPassword}
      aria-controls="password"
      className="-my-1 -mr-1 rounded p-2 text-muted transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand-green"
    >
      <span className="relative block size-5">
        <EyeIcon
          size={20}
          className={cn("absolute inset-0 transition-[opacity,scale] duration-200 ease-out", showPassword ? "scale-75 opacity-0" : "scale-100 opacity-100")}
        />
        <EyeOffIcon
          size={20}
          className={cn("absolute inset-0 transition-[opacity,scale] duration-200 ease-out", showPassword ? "scale-100 opacity-100" : "scale-75 opacity-0")}
        />
      </span>
    </button>
  );

  return (
    <form
      id="staff-login"
      noValidate
      onSubmit={submit}
      // The field boxes ease their border and focus ring in (scoped to this card; the shared Input is untouched).
      className="flex flex-col gap-4 [&_div:has(>input)]:transition-[border-color,box-shadow,background-color] [&_div:has(>input)]:duration-200 [&_div:has(>input)]:ease-out"
    >
      {expired ? (
        <div className="motion-safe:animate-rise-in">
          <InfoBanner>Your session has expired. Please sign in again.</InfoBanner>
        </div>
      ) : null}
      <div className="mb-1">
        <h2 className="font-display text-[26px] leading-[1.2] font-bold text-ink sm:text-[30px]">Welcome Back, Admin</h2>
        <p className="mt-1.5 text-body-sm text-ink-soft">Sign in to access your Caffino Grand admin dashboard.</p>
      </div>
      <Input
        id="email"
        label="Email"
        type="email"
        autoComplete="username"
        autoFocus
        required
        placeholder="name@caffinogrand.com"
        value={email}
        onChange={(e) => { setEmail(e.target.value); if (missing.email) setMissing((s) => ({ ...s, email: undefined })); }}
        error={missing.email}
      />
      <Input
        id="password"
        label="Password"
        type={showPassword ? "text" : "password"}
        autoComplete="current-password"
        required
        placeholder="Enter your password"
        value={password}
        onChange={(e) => { setPassword(e.target.value); if (missing.password) setMissing((s) => ({ ...s, password: undefined })); }}
        error={missing.password}
        suffix={passwordToggle}
        aria-describedby={!missing.password && error ? "staff-error" : undefined}
      />
      {error ? (
        <div className="motion-safe:animate-rise-in">
          <FormError id="staff-error" message={error} />
        </div>
      ) : null}
      <Button
        type="submit"
        fullWidth
        arrow
        loading={busy}
        // Lifts 1px with a soft shadow on hover, settles back and presses in on click; no movement with reduced motion.
        className="h-[52px] rounded-lg transition-[color,background-color,border-color,translate,scale,box-shadow]! duration-200 ease-out enabled:hover:-translate-y-px enabled:hover:shadow-md enabled:active:translate-y-px enabled:active:scale-[0.99] enabled:active:shadow-sm motion-reduce:enabled:hover:translate-y-0 motion-reduce:enabled:active:translate-y-0 motion-reduce:enabled:active:scale-100"
      >
        Sign in to Dashboard
      </Button>
      <p className="text-caption text-muted">Forgotten your password? Ask the Owner to reset it.</p>
    </form>
  );
}
