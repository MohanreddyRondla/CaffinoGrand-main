"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CloseIcon } from "./icons";

type DialogBaseProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  /** Prevent closing with Esc / backdrop while something is in progress. */
  dismissible?: boolean;
  className?: string;
};

/*
 * Page scroll lock shared by every open dialog. A counter (not a single flag) so that closing a
 * Modal opened on top of a Drawer (e.g. Reject over the order drawer) keeps the page locked until
 * the Drawer closes too.
 */
let openDialogs = 0;
function lockScroll() {
  openDialogs += 1;
  document.documentElement.style.overflow = "hidden";
}
function unlockScroll() {
  openDialogs = Math.max(0, openDialogs - 1);
  if (openDialogs === 0) document.documentElement.style.overflow = "";
}
/** Test helper: number of dialogs currently holding the scroll lock. */
export function openDialogCount() {
  return openDialogs;
}

/**
 * Shared behaviour for Modal and Drawer, built on the native <dialog> element:
 * focus moves into the dialog and the page behind is inert (Tab cannot leave the dialog), Esc
 * closes it unless `dismissible` is false (e.g. while saving), focus returns to the control that
 * opened it, and a backdrop click closes it.
 */
function useNativeDialog(open: boolean, onClose: () => void, dismissible: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    lockScroll();
    return () => {
      openRef.current = false;
      if (dialog.open) dialog.close();
      unlockScroll();
      // Browsers usually restore focus themselves; do it explicitly when focus was left on <body> or
      // inside the closed dialog.
      const active = document.activeElement;
      if (opener && opener.isConnected && (!active || active === document.body || dialog.contains(active))) {
        opener.focus();
      }
    };
  }, [open]);

  const handlers = {
    onCancel: (e: React.SyntheticEvent) => {
      e.preventDefault();
      if (dismissible) onClose();
    },
    // Some browsers close a dialog on a repeated Esc even when `cancel` was prevented. Keep React in
    // charge: report the close, or reopen while closing is not allowed (something is in progress).
    onClose: () => {
      const dialog = ref.current;
      // The close event is queued: ignore it when React already closed the dialog, or reopened it since.
      if (!dialog || !openRef.current || dialog.open) return;
      if (dismissible) onClose();
      else dialog.showModal();
    },
    onClick: (e: React.MouseEvent<HTMLDialogElement>) => {
      if (dismissible && e.target === e.currentTarget) onClose(); // click on the backdrop
    },
  };
  return { ref, handlers };
}

/**
 * Close (×) button shared by Modal and Drawer: 40px target, inherits the dialog's text colour so it
 * works on white and deep-green drawers. Disabled while the dialog may not be dismissed.
 */
function CloseButton({ onClose, disabled, className }: { onClose: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      disabled={disabled}
      aria-label="Close"
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-md text-current opacity-80 transition-[background-color,opacity]",
        "hover:bg-current/10 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
    >
      <CloseIcon size={22} />
    </button>
  );
}

/** Centered dialog (design: confirmation and feedback overlays). Fades and rises 8px in (globals.css, data-motion). */
export function Modal({ open, onClose, title, description, children, footer, dismissible = true, className }: DialogBaseProps) {
  const { ref, handlers } = useNativeDialog(open, onClose, dismissible);
  const titleId = useId();
  const descId = useId();
  return (
    <dialog
      ref={ref}
      {...handlers}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      data-motion="modal"
      className={cn(
        "m-auto w-[min(480px,calc(100vw-32px))] rounded-xl border border-line bg-white p-0 text-ink shadow-lg backdrop:bg-ink/45",
        className,
      )}
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="font-display text-h4 font-bold text-ink">
            {title}
          </h2>
          {dismissible ? <CloseButton onClose={onClose} className="-m-2" /> : null}
        </div>
        {description ? (
          <p id={descId} className="mt-2 text-body-sm text-ink-soft">
            {description}
          </p>
        ) : null}
        {children ? <div className="mt-4">{children}</div> : null}
      </div>
      {footer ? <div className="flex flex-col-reverse gap-3 border-t border-line px-6 py-4 sm:flex-row sm:justify-end">{footer}</div> : null}
    </dialog>
  );
}

/**
 * Side sheet (design: "Drawer – Add menu item", "Drawer – New booking", mobile menu drawer).
 * Slides in from the right (or left), full height. Enter / exit motion comes from globals.css (data-motion);
 * none with reduced motion.
 *
 * Scrolling: exactly one region scrolls, the body. The drawer is a column the height of the screen: a header
 * that never shrinks, the body (the only scroller), and a footer that never shrinks.
 * - The drawer itself must not scroll. A <dialog> scrolls by default, and anything absolutely positioned inside
 *   an unpositioned body (visually hidden labels, the native <select> under the custom dropdown) used to be laid
 *   out against the drawer and make it taller than the screen: a second scrollbar that dragged the header and
 *   footer away and showed blank space. So the drawer clips, and the body is the positioned container.
 * - The body does not pass a scroll on to the page when it reaches its end; the page behind is locked while any
 *   dialog is open (lockScroll above).
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismissible = true,
  side = "right",
  width = 480,
  className,
  hideTitle = false,
  headerStart,
}: DialogBaseProps & { side?: "left" | "right"; width?: number; hideTitle?: boolean; headerStart?: React.ReactNode }) {
  const { ref, handlers } = useNativeDialog(open, onClose, dismissible);
  const titleId = useId();
  const descId = useId();
  return (
    <dialog
      ref={ref}
      {...handlers}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      data-motion={side === "right" ? "drawer-right" : "drawer-left"}
      style={{ width: `min(${width}px, 100vw)` }}
      className={cn(
        "m-0 box-border h-dvh max-h-dvh max-w-none overflow-hidden border-0 p-0 shadow-lg backdrop:bg-ink/45",
        side === "right" ? "ml-auto" : "mr-auto",
        className ?? "bg-white text-ink",
      )}
    >
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        <div className={cn("flex shrink-0 items-center justify-between gap-4 px-6 py-5", hideTitle ? "" : "border-b border-line")}>
          {headerStart}
          <h2 id={titleId} className={cn("font-display text-h4 font-bold", hideTitle && "sr-only")}>
            {title}
          </h2>
          {description ? <p id={descId} className="sr-only">{description}</p> : null}
          <CloseButton onClose={onClose} disabled={!dismissible} className="-m-2 ml-auto" />
        </div>
        <ScrollBody label={typeof title === "string" ? title : "Content"}>{children}</ScrollBody>
        {/* Footer: always visible, the secondary action on the left and the main one on the right, sharing the
            width equally (design: Cancel + Save item). A hairline and a soft shadow lift it off the scrolling body. */}
        {footer ? (
          <div data-drawer-footer className="relative z-[1] flex shrink-0 gap-3 border-t border-line bg-inherit px-6 py-4 shadow-[0_-6px_16px_-8px_rgb(20_40_30/0.14)] [&>*]:min-w-0 [&>*]:flex-1">{footer}</div>
        ) : null}
      </div>
    </dialog>
  );
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"]), summary";

/**
 * Drawer body. When it scrolls but holds nothing that can take focus (e.g. a read-only setup view),
 * it becomes a focusable, labelled region so keyboard users can still scroll it (WCAG 2.1.1).
 * Otherwise it is a plain container (no extra Tab stop).
 */
function ScrollBody({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const needs = el.scrollHeight > el.clientHeight + 1 && !el.querySelector(FOCUSABLE);
      if (needs) {
        el.tabIndex = 0;
        el.setAttribute("role", "region");
        el.setAttribute("aria-label", label);
      } else {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-label");
      }
    };
    update();
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(el);
    return () => { mo.disconnect(); ro?.disconnect(); };
  }, [label]);
  // relative: absolutely positioned children are laid out inside the body, not against the drawer.
  // min-h-0: the body may be shorter than its content, so it scrolls instead of stretching the drawer.
  return <div ref={ref} data-drawer-body className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-6 pb-6">{children}</div>;
}
