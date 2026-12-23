"use client";

import { useEffect, useRef } from "react";
import { apiBaseUrl } from "./api";

export type OrderUpdate = { type: "order.updated"; kind: string; orderNumber: number; status: string; paymentStatus: string };

/**
 * Live order updates from /ws/orders (session cookie; the server sends a customer only their own
 * orders and staff the board). Messages carry no personal data: callers re-read through the REST
 * API. As a fallback, `onPoll` runs every `pollMs` (also while the socket is down), so the page stays
 * correct even where WebSockets are blocked.
 */
export function useOrderUpdates(onUpdate: (u: OrderUpdate) => void, onPoll: () => void, { enabled = true, pollMs = 20_000 } = {}) {
  const updateRef = useRef(onUpdate);
  const pollRef = useRef(onPoll);
  useEffect(() => {
    updateRef.current = onUpdate;
    pollRef.current = onPoll;
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let socket: WebSocket | null = null;
    let closed = false;
    let retry = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      if (closed || typeof WebSocket === "undefined") return;
      const base = apiBaseUrl() || window.location.origin;
      const url = base.replace(/^http/, "ws") + "/ws/orders";
      try {
        socket = new WebSocket(url);
      } catch {
        return;
      }
      socket.onopen = () => {
        retry = 0;
      };
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data?.type === "order.updated") updateRef.current(data as OrderUpdate);
        } catch {
          // ignore malformed frames
        }
      };
      socket.onclose = () => {
        socket = null;
        if (closed) return;
        retry = Math.min(retry + 1, 6);
        reconnectTimer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** retry));
      };
    };
    connect();
    const poll = setInterval(() => pollRef.current(), pollMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") pollRef.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      socket?.close();
    };
  }, [enabled, pollMs]);
}
