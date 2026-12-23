"use client";

import { useEffect, useState } from "react";

type Props = {
  /** Epoch milliseconds when the server allows the next resend (send time + cooldown). */
  availableAt: number;
  busy?: boolean;
  onResend: () => void;
};

/** "Resend OTP in 0:ss", then a "Resend OTP" link once the server's cooldown has passed. */
export function ResendTimer({ availableAt, busy, onResend }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= availableAt) window.clearInterval(id);
    }, 250);
    return () => window.clearInterval(id);
  }, [availableAt]);

  const left = Math.max(0, Math.ceil((availableAt - now) / 1000));
  if (left > 0) {
    const m = Math.floor(left / 60);
    const s = String(left % 60).padStart(2, "0");
    return (
      <p className="text-body-sm text-muted" aria-live="polite">
        Resend OTP in {m}:{s}
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={onResend}
      disabled={busy}
      className="self-start text-body-sm font-semibold text-brand-green underline-offset-4 hover:underline disabled:opacity-50"
    >
      {busy ? "Sending…" : "Resend OTP"}
    </button>
  );
}
