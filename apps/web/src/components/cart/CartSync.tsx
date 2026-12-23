"use client";

import { useEffect, useRef } from "react";
import { useCustomerSession } from "@/hooks/useSiteData";
import { cartStore, lineKey, toInput, type CartLine } from "@/lib/cart";
import { orderingApi } from "@/lib/orders";

/**
 * Keeps a logged-in customer's cart on the server so it follows them to another device.
 * - On sign-in: an empty local cart is restored from the server (names and photos come from a fresh
 *   quote); a non-empty local cart is saved to the server.
 * - Afterwards, changes are saved (debounced). Failures are silent: the local cart still works.
 * Guests are never synced. Only ids, quantities and notes are sent.
 */
export function CartSync() {
  const session = useCustomerSession();
  const signedIn = session.status === "signed-in";
  const ready = useRef(false);
  const lastSaved = useRef<number>(-1);

  useEffect(() => {
    if (!signedIn) {
      ready.current = false;
      return;
    }
    let cancelled = false;
    (async () => {
      const local = cartStore.get();
      try {
        if (local.lines.length === 0) {
          const saved = await orderingApi.savedCart();
          if (!cancelled && saved.lines.length > 0 && cartStore.get().lines.length === 0) {
            const quote = await orderingApi.quote(saved.lines);
            const restored: CartLine[] = quote.lines
              .filter((q) => q.name && q.slug && q.dietType)
              .map((q) => {
                const input = saved.lines[q.index];
                return {
                  ...input,
                  key: lineKey(input),
                  name: q.name!, slug: q.slug!, dietType: q.dietType!, imageUrl: q.imageUrl,
                  portionName: q.portionName, addOnNames: q.addOnNames, unitPrice: q.unitPrice ?? "0.00",
                };
              });
            if (!cancelled && cartStore.get().lines.length === 0) cartStore.replaceLines(restored);
          }
        } else {
          await orderingApi.saveCart(local.lines.map(toInput));
        }
      } catch {
        // Offline or API unavailable: keep the local cart.
      }
      if (!cancelled) {
        ready.current = true;
        lastSaved.current = cartStore.get().revision;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = cartStore.subscribe(() => {
      if (!ready.current) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const s = cartStore.get();
        if (s.revision === lastSaved.current) return;
        lastSaved.current = s.revision;
        orderingApi.saveCart(s.lines.map(toInput)).catch(() => undefined);
      }, 800);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [signedIn]);

  return null;
}
