"use client";

import { useSyncExternalStore } from "react";
import type { CartLineInput, Fulfilment } from "./orders";

/**
 * The cart.
 *
 * What is stored (localStorage "cg-cart", so the cart survives a refresh): menu item and option ids,
 * quantities, per-line notes, and display hints (name, photo, last quoted unit price) so the cart
 * renders instantly. Nothing personal and nothing payment-related is ever stored; prices are only
 * hints: the server re-prices every line (POST /api/v1/cart/quote) and again at checkout.
 *
 * For a logged-in customer the same lines are also saved on the server (Redis), so the cart follows
 * them to another device. See {@link syncCartWithServer}.
 */

export type CartLine = CartLineInput & {
  /** Stable identity: the same dish with the same options and note is one line. */
  key: string;
  name: string;
  slug: string;
  dietType: "VEG" | "NON_VEG" | "EGG";
  imageUrl: string | null;
  portionName: string | null;
  addOnNames: string[];
  /** Display hint only (decimal string); never sent to the server. */
  unitPrice: string;
};

export type CartState = {
  lines: CartLine[];
  fulfilment: Fulfilment;
  couponCode: string | null;
  /** Bumped on every change; lets the server sync skip writes it already made. */
  revision: number;
};

const STORAGE_KEY = "cg-cart";
export const MAX_QUANTITY = 99;
export const MAX_LINES = 50;
const EMPTY: CartState = { lines: [], fulfilment: "SELF_PICKUP", couponCode: null, revision: 0 };

let state: CartState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

export function lineKey(l: Pick<CartLineInput, "menuItemId" | "portionId" | "addOnIds" | "note">): string {
  const addOns = [...(l.addOnIds ?? [])].sort().join(",");
  return [l.menuItemId, l.portionId ?? "-", addOns, (l.note ?? "").trim().toLowerCase()].join("|");
}

function read(): CartState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<CartState>;
    const lines = Array.isArray(parsed.lines) ? parsed.lines.filter(isLine).slice(0, MAX_LINES) : [];
    return {
      lines,
      fulfilment: parsed.fulfilment === "DRIVE_IN" ? "DRIVE_IN" : "SELF_PICKUP",
      couponCode: typeof parsed.couponCode === "string" ? parsed.couponCode : null,
      revision: 0,
    };
  } catch {
    return EMPTY;
  }
}

function isLine(l: unknown): l is CartLine {
  const x = l as CartLine;
  return !!x && typeof x.menuItemId === "string" && typeof x.key === "string" && Number.isInteger(x.quantity)
    && x.quantity >= 1 && x.quantity <= MAX_QUANTITY;
}

function ensureLoaded() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  state = read();
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      state = { ...read(), revision: state.revision + 1 };
      listeners.forEach((l) => l());
    }
  });
}

function write(next: Omit<CartState, "revision">) {
  state = { ...next, revision: state.revision + 1 };
  try {
    if (state.lines.length === 0 && !state.couponCode) window.localStorage.removeItem(STORAGE_KEY);
    else {
      const { lines, fulfilment, couponCode } = state;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ lines, fulfilment, couponCode }));
    }
  } catch {
    // Storage unavailable (private mode): the cart still works for this page view.
  }
  listeners.forEach((l) => l());
}

export const cartStore = {
  subscribe(listener: () => void) {
    ensureLoaded();
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get(): CartState {
    ensureLoaded();
    return state;
  },
  /** Adds a line, or increases the quantity of the identical line. Returns the resulting quantity. */
  add(line: Omit<CartLine, "key">): number {
    ensureLoaded();
    const key = lineKey(line);
    const existing = state.lines.find((l) => l.key === key);
    if (existing) {
      const quantity = Math.min(MAX_QUANTITY, existing.quantity + line.quantity);
      write({ ...state, lines: state.lines.map((l) => (l.key === key ? { ...l, ...line, key, quantity } : l)) });
      return quantity;
    }
    if (state.lines.length >= MAX_LINES) throw new Error("Your cart is full. Please check out or remove items first.");
    const quantity = Math.min(MAX_QUANTITY, Math.max(1, line.quantity));
    write({ ...state, lines: [...state.lines, { ...line, key, quantity }] });
    return quantity;
  },
  setQuantity(key: string, quantity: number) {
    ensureLoaded();
    if (quantity < 1) return cartStore.remove(key);
    write({ ...state, lines: state.lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(MAX_QUANTITY, quantity) } : l)) });
  },
  remove(key: string) {
    ensureLoaded();
    write({ ...state, lines: state.lines.filter((l) => l.key !== key) });
  },
  /** Removes lines the server reported as not orderable. */
  removeKeys(keys: string[]) {
    ensureLoaded();
    write({ ...state, lines: state.lines.filter((l) => !keys.includes(l.key)) });
  },
  /** Refreshes display hints from a server quote (never affects what is charged). */
  updateHints(hints: Record<string, Partial<Pick<CartLine, "name" | "imageUrl" | "unitPrice" | "portionName" | "addOnNames" | "slug" | "dietType">>>) {
    ensureLoaded();
    let changed = false;
    const lines = state.lines.map((l) => {
      const h = hints[l.key];
      if (!h) return l;
      const next = { ...l, ...Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null && v !== undefined)) };
      if (JSON.stringify(next) !== JSON.stringify(l)) changed = true;
      return next;
    });
    if (changed) write({ ...state, lines });
  },
  setFulfilment(fulfilment: Fulfilment) {
    ensureLoaded();
    if (state.fulfilment !== fulfilment) write({ ...state, fulfilment });
  },
  setCoupon(couponCode: string | null) {
    ensureLoaded();
    write({ ...state, couponCode: couponCode?.trim() ? couponCode.trim().toUpperCase() : null });
  },
  /** Replaces the lines (server cart restore). */
  replaceLines(lines: CartLine[]) {
    ensureLoaded();
    write({ ...state, lines: lines.slice(0, MAX_LINES) });
  },
  clear() {
    ensureLoaded();
    write({ ...EMPTY });
  },
};

export function useCart(): CartState {
  return useSyncExternalStore(cartStore.subscribe, cartStore.get, () => EMPTY);
}

export function useCartCount(): number {
  const cart = useCart();
  return cart.lines.reduce((sum, l) => sum + l.quantity, 0);
}

/** What the server needs for a line: ids, quantity and note. Never a price. */
export function toInput(l: CartLine): CartLineInput {
  return { menuItemId: l.menuItemId, portionId: l.portionId ?? null, addOnIds: l.addOnIds ?? [], quantity: l.quantity, note: l.note ?? null };
}

const noSubscribe = () => () => undefined;

/** False during the server render and hydration, true once the browser cart can be read. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}
