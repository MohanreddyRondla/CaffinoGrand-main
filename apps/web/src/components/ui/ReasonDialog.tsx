"use client";

import { useEffect, useState } from "react";
import { Button } from "./Button";
import { Textarea } from "./Field";
import { Modal } from "./Modal";

/**
 * Confirmation that needs a written reason (reject an order, decline or cancel a booking, mark an
 * enquiry lost…). One shared dialog instead of a copy per screen:
 * - the reason is required (an inline error, linked to the field, if it is empty);
 * - the text starts empty every time the dialog opens (no leftover from a previous order);
 * - while `busy`, it cannot be dismissed and Confirm shows a spinner (no double submission);
 * - the footer stacks on phones (Modal's layout).
 */
export function ReasonDialog({ open, title, description, label = "Reason", placeholder, confirmLabel, cancelLabel = "Back", tone = "danger", busy, maxLength = 300, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  description?: string;
  label?: string;
  placeholder?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
  busy?: boolean;
  maxLength?: number;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Start empty each time it opens (state is reset when the dialog closes).
  useEffect(() => {
    if (open) return;
    const t = window.setTimeout(() => { setReason(""); setError(null); }, 0);
    return () => window.clearTimeout(t);
  }, [open]);

  const confirm = () => {
    const text = reason.trim();
    if (!text) {
      setError("Please give a reason.");
      return;
    }
    if (!busy) onConfirm(text);
  };

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      dismissible={!busy}
      footer={
        <>
          <Button variant="outline" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
          <Button variant={tone === "danger" ? "danger" : "secondary"} loading={busy} onClick={confirm}>{confirmLabel}</Button>
        </>
      }
    >
      <Textarea
        label={label}
        value={reason}
        onChange={(e) => { setReason(e.target.value); if (error) setError(null); }}
        maxLength={maxLength}
        rows={3}
        required
        placeholder={placeholder}
        error={error}
      />
    </Modal>
  );
}
