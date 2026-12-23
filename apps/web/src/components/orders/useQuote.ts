"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cartStore, toInput, useCart } from "@/lib/cart";
import { ApiError } from "@/lib/api";
import { orderingApi, type Fulfilment, type Quote } from "@/lib/orders";

/**
 * Prices the current cart on the server whenever it changes (debounced). The quote is the only
 * source of amounts shown in the cart and checkout; the cart's stored prices are hints.
 */
export function useQuote() {
  const cart = useCart();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const seq = useRef(0);

  const request = useMemo(
    () => JSON.stringify({ lines: cart.lines.map(toInput), coupon: cart.couponCode, fulfilment: cart.fulfilment }),
    [cart.lines, cart.couponCode, cart.fulfilment],
  );

  useEffect(() => {
    const { lines, coupon, fulfilment } = JSON.parse(request) as { lines: ReturnType<typeof toInput>[]; coupon: string | null; fulfilment: Fulfilment };
    const id = ++seq.current;
    if (lines.length === 0) return; // an empty cart needs no quote (see "empty" below)
    const timer = setTimeout(() => {
      setLoading(true);
      orderingApi.quote(lines, coupon, fulfilment).then(
        (q) => {
          if (id !== seq.current) return;
          setQuote(q);
          setError(null);
          setLoading(false);
          // Refresh names, photos and unit prices shown before the next quote arrives.
          const keys = cartStore.get().lines.map((l) => l.key);
          const hints = Object.fromEntries(
            q.lines.filter((l) => l.name && keys[l.index]).map((l) => [keys[l.index], {
              name: l.name!, imageUrl: l.imageUrl, unitPrice: l.unitPrice ?? undefined, portionName: l.portionName,
              addOnNames: l.addOnNames, slug: l.slug ?? undefined, dietType: l.dietType ?? undefined,
            }]),
          );
          cartStore.updateHints(hints);
        },
        (e: ApiError) => {
          if (id !== seq.current) return;
          setError(e);
          setLoading(false);
        },
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [request, nonce]);

  const empty = cart.lines.length === 0;
  // A quote is only shown while it matches the cart it was made for.
  const current = quote && !empty && quote.lines.length === cart.lines.length ? quote : null;
  return { cart, quote: current, error: empty ? null : error, loading: !empty && (loading || !current), refresh: () => setNonce((n) => n + 1) };
}
