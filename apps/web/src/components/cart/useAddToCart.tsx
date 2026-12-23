"use client";

import { useCallback } from "react";
import { useToast } from "@/components/ui/Toast";
import { cartStore, type CartLine } from "@/lib/cart";

/** Adds a line to the cart and confirms with a toast. Returns false when the cart is full. */
export function useAddToCart() {
  const toast = useToast();
  return useCallback((line: Omit<CartLine, "key">) => {
    try {
      const quantity = cartStore.add(line);
      const extra = line.portionName ? ` (${line.portionName})` : "";
      toast.show(quantity > line.quantity ? `${line.name}${extra}: now ${quantity} in your cart.` : `${line.name}${extra} added to your cart.`);
      return true;
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Could not add to the cart.", "error");
      return false;
    }
  }, [toast]);
}
