"use client";

import { useSyncExternalStore } from "react";
import { apiBaseUrl } from "@/lib/api";
import type { RestaurantInfo } from "@/lib/types";

/**
 * Small shared stores for data every page's chrome needs (announcement hours, WhatsApp number,
 * signed-in state in the header). Each is fetched once per page load and shared by all components.
 * The session probe is silent: a guest with an old cookie is simply "signed out", without the
 * "session expired" notice (that notice is for pages that need a session).
 */

type Store<T> = { value: T; listeners: Set<() => void>; started: boolean };

function createStore<T>(initial: T, load: () => Promise<T>) {
  const store: Store<T> = { value: initial, listeners: new Set(), started: false };
  const set = (v: T) => {
    store.value = v;
    store.listeners.forEach((l) => l());
  };
  return {
    subscribe(listener: () => void) {
      store.listeners.add(listener);
      if (!store.started) {
        store.started = true;
        load().then(set, () => undefined);
      }
      return () => store.listeners.delete(listener);
    },
    get: () => store.value,
    set,
    reset() {
      store.started = false;
      set(initial);
    },
  };
}

async function getJson<T>(path: string): Promise<T | null> {
  const res = await fetch(`${apiBaseUrl()}${path}`, { credentials: "include", headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  const body = await res.json();
  return body?.success ? (body.data as T) : null;
}

export type CustomerSessionState = { status: "loading" | "signed-in" | "signed-out"; name: string | null };

const restaurantStore = createStore<RestaurantInfo | null>(null, () => getJson<RestaurantInfo>("/api/v1/public/restaurant"));

const sessionStore = createStore<CustomerSessionState>({ status: "loading", name: null }, async () => {
  const me = await getJson<{ fullName: string | null }>("/api/v1/auth/customer/me").catch(() => null);
  return me ? { status: "signed-in", name: me.fullName } : { status: "signed-out", name: null };
});

const SERVER_SESSION: CustomerSessionState = { status: "loading", name: null };

/** Public restaurant info (null while loading or if the API is unreachable). */
export function useRestaurant(): RestaurantInfo | null {
  return useSyncExternalStore(restaurantStore.subscribe, restaurantStore.get, () => null);
}

/** Whether a customer is signed in (for the header). */
export function useCustomerSession(): CustomerSessionState {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get, () => SERVER_SESSION);
}

/** Call after login / logout so the header updates. */
export function refreshCustomerSession() {
  sessionStore.reset();
}

export function markSignedIn(name: string | null) {
  sessionStore.set({ status: "signed-in", name });
}
