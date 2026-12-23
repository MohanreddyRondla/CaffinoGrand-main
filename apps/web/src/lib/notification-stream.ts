"use client";

import { useEffect, useRef } from "react";
import type { StaffNotification } from "./admin-notifications";
import { apiBaseUrl } from "./api";

export type NotificationPush = { type: "notification.created"; notification: StaffNotification; unread: number };

/**
 * Live staff notifications from /ws/notifications (session cookie; the server sends each staff member
 * only their own). The socket is a convenience on top of what is stored: `onConnected` runs every time
 * the connection opens (first connect and every reconnect) so the caller can re-read the unread count
 * and list from the REST API, and `onPoll` runs every `pollMs` and when the tab becomes visible again,
 * so the bell stays right even where WebSockets are blocked.
 */
export function useStaffNotificationStream(
  onPush: (push: NotificationPush) => void,
  onConnected: () => void,
  onPoll: () => void,
  { enabled = true, pollMs = 60_000 } = {},
) {
  const pushRef = useRef(onPush);
  const connectedRef = useRef(onConnected);
  const pollRef = useRef(onPoll);
  useEffect(() => {
    pushRef.current = onPush;
    connectedRef.current = onConnected;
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
      try {
        socket = new WebSocket(base.replace(/^http/, "ws") + "/ws/notifications");
      } catch {
        return;
      }
      socket.onopen = () => {
        // After a reconnect, anything stored while offline is picked up from the API.
        if (retry > 0) connectedRef.current();
        retry = 0;
      };
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data?.type === "notification.created" && data.notification?.id) pushRef.current(data as NotificationPush);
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
