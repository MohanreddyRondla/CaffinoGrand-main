import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  document.cookie.split(";").forEach((c) => {
    const name = c.split("=")[0].trim();
    if (name) document.cookie = `${name}=; Max-Age=0; path=/`;
  });
});

// jsdom does not implement modal dialogs fully; emulate the parts the components use.
if (typeof HTMLDialogElement !== "undefined") {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

// The admin shell shows the notification bell on every admin screen (Phase 10). Unit tests have no API or
// WebSocket to talk to, so by default the bell reads an empty list and the live channel is not opened.
// Tests about notifications replace these with vi.spyOn / their own mock of the stream.
vi.mock("@/lib/notification-stream", () => ({ useStaffNotificationStream: vi.fn() }));
vi.mock("@/lib/admin-notifications", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin-notifications")>();
  const empty = { notifications: [], unread: 0, page: 0, size: 20, totalPages: 0, total: 0 };
  return {
    ...actual,
    adminNotificationApi: { ...actual.adminNotificationApi, list: vi.fn(async () => empty), unreadCount: vi.fn(async () => ({ unread: 0 })) },
  };
});

// next/navigation is only available inside the Next.js runtime.
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
  return {
    useRouter: () => router,
    usePathname: () => (globalThis as { __pathname?: string }).__pathname ?? "/",
    useSearchParams: () => new URLSearchParams((globalThis as { __search?: string }).__search ?? ""),
  };
});
