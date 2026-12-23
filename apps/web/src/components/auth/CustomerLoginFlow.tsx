"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { FormError, InfoBanner } from "@/components/ui/FormError";
import { ApiError } from "@/lib/api";
import { markSignedIn } from "@/hooks/useSiteData";
import { customerAuth, isValidIndianMobile, safeNext } from "@/lib/auth";
import { LegalNote } from "./LegalNote";
import { OtpInput } from "./OtpInput";
import { PhoneField } from "./PhoneField";
import { ResendTimer } from "./ResendTimer";

type Step = { kind: "phone" } | { kind: "otp"; maskedPhone: string; resendAfter: number; sentAt: number };

/**
 * Customer login: "Login or sign up" (mobile number) → "Enter the OTP".
 * Matches the approved Login (OTP) and Verify OTP screens.
 */
export function CustomerLoginFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"), "/account");
  const expired = params.get("expired") === "1";

  const [step, setStep] = useState<Step>({ kind: "phone" });
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendOtp() {
    setError(null);
    if (!isValidIndianMobile(phone)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setBusy(true);
    try {
      const res = await customerAuth.requestOtp(phone);
      setCode("");
      setStep({ kind: "otp", maskedPhone: res.maskedPhone, resendAfter: res.resendAfterSeconds, sentAt: Date.now() });
    } catch (e) {
      const err = e as ApiError;
      setError(err.message);
      if (step.kind === "otp" && err.retryAfterSeconds) {
        setStep({ ...step, resendAfter: err.retryAfterSeconds, sentAt: Date.now() });
      }
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (code.length !== 6) {
      setError("Enter the 6-digit code from the SMS.");
      return;
    }
    setBusy(true);
    try {
      const result = await customerAuth.verifyOtp(phone, code);
      markSignedIn(result.customer.fullName);
      router.replace(next);
      router.refresh();
    } catch (e) {
      const err = e as ApiError;
      setError(err.message);
      if (err.code === "OTP_ATTEMPTS_EXCEEDED" || err.code === "OTP_EXPIRED") setCode("");
      setBusy(false);
    }
  }

  if (step.kind === "phone") {
    return (
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void sendOtp();
        }}
        className="flex flex-col gap-5"
      >
        {expired ? <InfoBanner>Your session has expired. Please log in again.</InfoBanner> : null}
        <div>
          <h2 className="font-display text-h3 font-bold text-ink">Login or sign up</h2>
          <p className="mt-3 text-body-sm text-ink-soft">
            Enter your mobile number. We’ll send a one-time password (OTP).
          </p>
        </div>
        <PhoneField value={phone} onChange={setPhone} invalid={!!error} describedBy={error ? "login-error" : undefined} autoFocus />
        <FormError id="login-error" message={error} />
        <Button type="submit" fullWidth arrow loading={busy}>
          Send OTP
        </Button>
        <LegalNote />
      </form>
    );
  }

  return (
    <form noValidate onSubmit={verify} className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-h3 font-bold text-ink">Enter the OTP</h2>
        <p className="mt-3 text-body-sm text-ink-soft">
          We sent a 6-digit code to +91 {phone.slice(0, 5)} {phone.slice(5)}.{" "}
          <button
            type="button"
            className="font-semibold text-brand-green underline-offset-4 hover:underline"
            onClick={() => {
              setStep({ kind: "phone" });
              setError(null);
              setCode("");
            }}
          >
            Change number
          </button>
        </p>
      </div>
      <OtpInput value={code} onChange={setCode} invalid={!!error} describedBy={error ? "otp-error" : undefined} disabled={busy} />
      <FormError id="otp-error" message={error} />
      <Button type="submit" fullWidth arrow loading={busy} disabled={code.length !== 6}>
        Verify &amp; continue
      </Button>
      <ResendTimer availableAt={step.sentAt + step.resendAfter * 1000} busy={busy} onResend={() => void sendOtp()} />
      <LegalNote />
    </form>
  );
}
