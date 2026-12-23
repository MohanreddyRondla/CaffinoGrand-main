"use client";

import { useEffect, useRef } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

type Props = {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  /** "danger" for destructive actions such as "Reject order". */
  tone?: "default" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
};

/** Repeat clicks on Confirm within this window are ignored (double-click / double-tap). */
const REPEAT_GUARD_MS = 800;

/**
 * Confirmation dialog for irreversible or significant actions (logout, reject, cancel booking…).
 * While `busy` the dialog cannot be dismissed and Confirm shows a spinner. A double click on
 * Confirm calls `onConfirm` only once, even before the caller has set `busy`.
 */
export function ConfirmDialog({ open, title, description, confirmLabel, cancelLabel = "Cancel", busy, tone = "default", onConfirm, onCancel }: Props) {
  const lastConfirm = useRef(0);
  useEffect(() => {
    if (!open) lastConfirm.current = 0;
  }, [open]);

  function confirm() {
    const now = Date.now();
    if (busy || now - lastConfirm.current < REPEAT_GUARD_MS) return;
    lastConfirm.current = now;
    onConfirm();
  }

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      dismissible={!busy}
      footer={
        <>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone === "danger" ? "danger" : "secondary"} onClick={confirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
