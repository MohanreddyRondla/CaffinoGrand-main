"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SESSION_EXPIRED_EVENT } from "@/lib/api";
import { Button } from "@/components/ui/Button";

/**
 * Shown when any API call reports SESSION_EXPIRED (idle or absolute timeout, logout on another
 * device, password or role change). Offers to log in again and come back to the current page.
 */
export function SessionExpiredNotice() {
  const [visible, setVisible] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const show = () => setVisible(true);
    window.addEventListener(SESSION_EXPIRED_EVENT, show);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, show);
  }, []);

  if (!visible) return null;
  const staff = pathname.startsWith("/admin");
  const loginUrl = `${staff ? "/admin/login" : "/login"}?expired=1&next=${encodeURIComponent(pathname)}`;

  return (
    <div
      role="alertdialog"
      aria-labelledby="session-expired-title"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl flex-col gap-3 rounded-xl border border-line bg-white p-4 shadow-lg sm:flex-row sm:items-center"
    >
      <div className="flex-1">
        <p id="session-expired-title" className="text-body font-semibold text-ink">
          Your session has expired
        </p>
        <p className="text-body-sm text-ink-soft">For your security, please log in again to continue.</p>
      </div>
      <Button
        onClick={() => {
          setVisible(false);
          router.push(loginUrl);
        }}
      >
        Log in again
      </Button>
    </div>
  );
}
