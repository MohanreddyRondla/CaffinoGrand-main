"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AlertIcon, CheckCircleIcon, CloseIcon, InfoIcon } from "./icons";

export type ToastTone = "success" | "error" | "info";
type ToastItem = { id: number; tone: ToastTone; message: string };

type ToastApi = { show: (message: string, tone?: ToastTone) => void; dismiss: (id: number) => void };

const ToastContext = createContext<ToastApi | null>(null);

const toneStyles: Record<ToastTone, { box: string; icon: ReactNode }> = {
  success: { box: "border-success bg-success-bg [&_.toast-icon]:text-success", icon: <CheckCircleIcon size={22} /> },
  error: { box: "border-error bg-error-bg [&_.toast-icon]:text-error", icon: <AlertIcon size={22} /> },
  info: { box: "border-info bg-info-bg [&_.toast-icon]:text-info", icon: <InfoIcon size={22} /> },
};

/** How long success and info toasts stay (paused while hovered or focused). Errors stay until dismissed. */
export const TOAST_DURATION_MS = 6000;

/**
 * Feedback toasts (design: the green "… – customer notified" overlays). Announced to screen
 * readers through a polite live region (errors use an assertive one). At most three are shown;
 * the oldest goes first. Success and info toasts close after TOAST_DURATION_MS unless the pointer
 * or keyboard focus is on them; error toasts stay until the user dismisses them, so a failure is
 * never missed. New toasts fade and drop in 8px (200ms; none with reduced motion). They leave at once: holding a
 * dismissed message on screen would keep it in the live region and delay the next one.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (message: string, tone: ToastTone = "success") => {
      const id = nextId.current++;
      setItems((list) => [...list.slice(-2), { id, tone, message }]);
    },
    [],
  );
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 top-4 z-(--z-toast) flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:items-end">
        <div aria-live="polite" className="contents">
          {items.filter((t) => t.tone !== "error").map((t) => <ToastView key={t.id} item={t} onDismiss={dismiss} />)}
        </div>
        <div aria-live="assertive" className="contents">
          {items.filter((t) => t.tone === "error").map((t) => <ToastView key={t.id} item={t} onDismiss={dismiss} />)}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const tone = toneStyles[item.tone];
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const persistent = item.tone === "error";
  const paused = hovered || focused;
  // Remaining time survives pauses: pausing stops the clock, resuming continues it.
  const remaining = useRef(TOAST_DURATION_MS);
  useEffect(() => {
    if (persistent || paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onDismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(1000, remaining.current - (Date.now() - started));
    };
  }, [persistent, paused, item.id, onDismiss]);

  return (
    <div
      role={persistent ? "alert" : "status"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
      className={cn("pointer-events-auto flex w-full max-w-[380px] items-center gap-3 rounded-lg border px-4 py-3.5 text-ink shadow-md motion-safe:animate-toast-in", tone.box)}
    >
      <span className="toast-icon shrink-0">{tone.icon}</span>
      <p className="flex-1 text-body-sm">{item.message}</p>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(item.id)}
        className="-m-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <CloseIcon size={16} />
      </button>
    </div>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return api;
}
